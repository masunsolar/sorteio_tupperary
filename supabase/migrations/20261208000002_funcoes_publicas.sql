-- =====================================================================
-- Funções chamadas pelo servidor (service_role) em nome do público.
-- Todas revalidam tudo: o servidor também valida, mas o banco não confia nele.
-- =====================================================================

-- Lista de rifas visíveis (página inicial).
create function public.pub_rifas() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.ordem, x.fim_vendas desc), '[]'::jsonb)
  from (
    select r.slug, r.titulo, r.status::text as status, r.fim_vendas, r.data_sorteio,
           r.preco_centavos, r.total_numeros,
           (r.status = 'aberta' and now() < r.fim_vendas) as vendas_abertas,
           case when r.status = 'aberta' and now() < r.fim_vendas then 0
                when r.status in ('aberta', 'encerrada') then 1 else 2 end as ordem,
           (select p.foto_path from app.premios p where p.rifa_id = r.id order by p.colocacao limit 1) as foto_path,
           (select count(*) from app.reserva_numeros rn join app.reservas rv on rv.id = rn.reserva_id
             where rn.rifa_id = r.id and app.reserva_ativa(rv.status, rv.expira_em))::int as ocupados
      from app.rifas r
     where r.status <> 'rascunho'
  ) x
$$;

-- Dados públicos de uma rifa. Nunca devolve telefone, nome completo ou token.
create function public.pub_rifa(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r app.rifas;
  v jsonb;
begin
  select * into r from app.rifas where slug = p_slug and status <> 'rascunho';
  if not found then
    return null;
  end if;

  select jsonb_build_object(
    'id', r.id,
    'slug', r.slug,
    'titulo', r.titulo,
    'descricao', r.descricao,
    'total_numeros', r.total_numeros,
    'preco_centavos', r.preco_centavos,
    'fim_vendas', r.fim_vendas,
    'data_sorteio', r.data_sorteio,
    'link_live', r.link_live,
    'status', r.status,
    'vendas_abertas', (r.status = 'aberta' and now() < r.fim_vendas),
    'agora', now(),
    'premios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'colocacao', p.colocacao, 'titulo', p.titulo,
               'descricao', p.descricao, 'valor_centavos', p.valor_centavos,
               'foto_path', p.foto_path) order by p.colocacao)
        from app.premios p where p.rifa_id = r.id), '[]'::jsonb),
    'reservados', coalesce((
      select jsonb_agg(rn.numero order by rn.numero)
        from app.reserva_numeros rn join app.reservas rv on rv.id = rn.reserva_id
       where rn.rifa_id = r.id and rv.status <> 'paga' and app.reserva_ativa(rv.status, rv.expira_em)), '[]'::jsonb),
    'pagos', coalesce((
      select jsonb_agg(jsonb_build_object('n', rn.numero, 'nome', app.nome_curto(rv.nome)) order by rn.numero)
        from app.reserva_numeros rn join app.reservas rv on rv.id = rn.reserva_id
       where rn.rifa_id = r.id and rv.status = 'paga'), '[]'::jsonb),
    'participantes', coalesce((
      select jsonb_agg(jsonb_build_object('nome', nome, 'qtd', qtd) order by nome)
        from (
          select app.nome_curto(min(rv.nome)) as nome, count(rn.numero)::int as qtd
            from app.reservas rv join app.reserva_numeros rn on rn.reserva_id = rv.id
           where rv.rifa_id = r.id and rv.status = 'paga'
           group by coalesce(rv.telefone, lower(rv.nome))
        ) s), '[]'::jsonb),
    'resultados', coalesce((
      select jsonb_agg(jsonb_build_object(
               'colocacao', p.colocacao, 'premio', p.titulo, 'numero', s.numero,
               'nome', s.ganhador_nome_curto, 'sorteado_em', s.sorteado_em) order by p.colocacao)
        from app.sorteios s join app.premios p on p.id = s.premio_id
       where s.rifa_id = r.id), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- Reserva atômica de números.
create function public.pub_reservar(
  p_slug text, p_numeros int[], p_nome text, p_telefone text
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  r        app.rifas;
  cfg      app.configuracoes;
  v_nums   int[];
  v_nome   text;
  v_tel    text;
  v_ja     int;
  v_id     uuid;
  v_codigo text;
  v_token  text;
  v_expira timestamptz;
  v_ins    int;
  v_pegos  int[];
begin
  -- FOR SHARE: impede que a rifa seja encerrada/sorteada no meio desta reserva.
  select * into r from app.rifas where slug = p_slug for share;
  if not found or r.status = 'rascunho' then
    raise exception 'RIFA_NAO_ENCONTRADA' using detail = 'Rifa não encontrada.';
  end if;
  if r.status <> 'aberta' or now() >= r.fim_vendas then
    raise exception 'VENDAS_ENCERRADAS' using detail = 'As vendas desta rifa foram encerradas.';
  end if;

  select * into cfg from app.configuracoes where id = 1;
  if cfg.pix_chave is null or cfg.recebedor_nome is null or cfg.recebedor_cidade is null then
    raise exception 'PIX_NAO_CONFIGURADO' using detail = 'Pagamento ainda não configurado.';
  end if;

  v_nome := app.validar_nome(p_nome);
  v_tel  := app.validar_telefone(p_telefone, true);
  v_nums := app.validar_numeros(p_numeros, r.total_numeros, cfg.max_pendentes_por_pessoa);

  -- Serializa reservas da MESMA pessoa nesta rifa (evita burlar o limite
  -- disparando várias requisições ao mesmo tempo).
  perform pg_advisory_xact_lock(hashtextextended(r.id::text || ':' || v_tel, 0));

  select count(*) into v_ja
    from app.reserva_numeros rn join app.reservas rv on rv.id = rn.reserva_id
   where rv.rifa_id = r.id and rv.telefone = v_tel
     and rv.status in ('pendente', 'aguardando')
     and app.reserva_ativa(rv.status, rv.expira_em);

  if v_ja + array_length(v_nums, 1) > cfg.max_pendentes_por_pessoa then
    raise exception 'LIMITE_PENDENTES' using detail = format(
      'Você já tem %s número(s) aguardando pagamento. O limite é %s por pessoa até a confirmação.',
      v_ja, cfg.max_pendentes_por_pessoa);
  end if;

  perform app.expirar_reservas(r.id);

  v_token  := app.gerar_token();
  v_expira := now() + make_interval(mins => cfg.minutos_reserva);

  loop
    v_codigo := app.gerar_codigo();
    begin
      insert into app.reservas (rifa_id, codigo, nome, telefone, token_hash, numeros, valor_centavos, status, origem, expira_em)
      values (r.id, v_codigo, v_nome, v_tel, app.hash_token(v_token), v_nums,
              array_length(v_nums, 1) * r.preco_centavos, 'pendente', 'site', v_expira)
      returning id into v_id;
      exit;
    exception when unique_violation then
      -- colisão de código (raríssima): tenta outro
    end;
  end loop;

  -- Inserção em ordem crescente: evita deadlock entre pedidos que se sobrepõem.
  -- ON CONFLICT DO NOTHING + contagem: se faltou algum, desfaz TUDO.
  insert into app.reserva_numeros (rifa_id, numero, reserva_id)
  select r.id, n, v_id from unnest(v_nums) as n order by n
  on conflict (rifa_id, numero) do nothing;
  get diagnostics v_ins = row_count;

  if v_ins <> array_length(v_nums, 1) then
    select array_agg(n order by n) into v_pegos
      from unnest(v_nums) n
     where not exists (select 1 from app.reserva_numeros rn
                        where rn.rifa_id = r.id and rn.numero = n and rn.reserva_id = v_id);
    raise exception 'NUMERO_INDISPONIVEL'
      using detail = array_to_string(v_pegos, ',');
  end if;

  return jsonb_build_object(
    'codigo', v_codigo,
    'token', v_token,
    'valor_centavos', array_length(v_nums, 1) * r.preco_centavos,
    'numeros', to_jsonb(v_nums),
    'expira_em', v_expira
  );
end $$;

-- Consulta do link privado "meus números".
create function public.pub_minha_reserva(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  rv  app.reservas;
  r   app.rifas;
  cfg app.configuracoes;
  v_status text;
  v_mostrar_pix boolean;
begin
  if p_token is null or char_length(p_token) <> 43 then
    return null;
  end if;
  select * into rv from app.reservas where token_hash = app.hash_token(p_token);
  if not found then
    return null;
  end if;
  select * into r from app.rifas where id = rv.rifa_id;
  select * into cfg from app.configuracoes where id = 1;

  v_status := app.status_efetivo(rv.status, rv.expira_em);
  v_mostrar_pix := v_status in ('pendente', 'aguardando');

  return jsonb_build_object(
    'codigo', rv.codigo,
    'nome', rv.nome,
    'numeros', to_jsonb(rv.numeros),
    'valor_centavos', rv.valor_centavos,
    'status', v_status,
    'origem', rv.origem,
    'expira_em', rv.expira_em,
    'criado_em', rv.criado_em,
    'agora', now(),
    'rifa', jsonb_build_object(
      'slug', r.slug, 'titulo', r.titulo, 'status', r.status,
      'fim_vendas', r.fim_vendas, 'data_sorteio', r.data_sorteio, 'link_live', r.link_live,
      'total_numeros', r.total_numeros,
      'qtd_premios', (select count(*) from app.premios p where p.rifa_id = r.id),
      'qtd_sorteados', (select count(*) from app.sorteios s where s.rifa_id = r.id)),
    'pix', case when v_mostrar_pix then jsonb_build_object(
      'chave', cfg.pix_chave, 'tipo', cfg.pix_tipo,
      'nome', cfg.recebedor_nome, 'cidade', cfg.recebedor_cidade) end,
    'whatsapp_contato', cfg.whatsapp_contato,
    'premios_ganhos', coalesce((
      select jsonb_agg(jsonb_build_object('colocacao', p.colocacao, 'premio', p.titulo, 'numero', s.numero)
                       order by p.colocacao)
        from app.sorteios s join app.premios p on p.id = s.premio_id
       where s.reserva_id = rv.id), '[]'::jsonb)
  );
end $$;

-- Cliente avisa "já paguei": a reserva deixa de expirar.
create function public.pub_informar_pagamento(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare rv app.reservas;
begin
  if p_token is null or char_length(p_token) <> 43 then
    raise exception 'RESERVA_NAO_ENCONTRADA' using detail = 'Link inválido.';
  end if;
  select * into rv from app.reservas where token_hash = app.hash_token(p_token) for update;
  if not found then
    raise exception 'RESERVA_NAO_ENCONTRADA' using detail = 'Link inválido.';
  end if;

  if rv.status = 'aguardando' or rv.status = 'paga' then
    return jsonb_build_object('status', rv.status);  -- idempotente
  end if;
  if rv.status = 'pendente' and rv.expira_em <= now() then
    raise exception 'RESERVA_EXPIRADA' using detail = 'O prazo para pagamento terminou.';
  end if;
  if rv.status <> 'pendente' then
    raise exception 'STATUS_INVALIDO' using detail = 'Esta reserva não está mais ativa.';
  end if;

  update app.reservas
     set status = 'aguardando', informou_pagamento_em = now(), expira_em = null
   where id = rv.id;
  return jsonb_build_object('status', 'aguardando');
end $$;

-- Rate limit por janela fixa. Devolve true se ainda está dentro do limite.
create function public.pub_rate_limit(p_chave text, p_max int, p_janela_seg int) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_janela timestamptz;
  v_cont   int;
begin
  if p_chave is null or char_length(p_chave) > 200 or p_max < 1 or p_janela_seg < 1 then
    raise exception 'RATE_LIMIT_PARAMETROS';
  end if;
  v_janela := to_timestamp(floor(extract(epoch from now()) / p_janela_seg) * p_janela_seg);
  insert into app.rate_limits as rl (chave, janela_inicio, contador)
  values (p_chave, v_janela, 1)
  on conflict (chave, janela_inicio) do update set contador = rl.contador + 1
  returning contador into v_cont;

  if random() < 0.01 then
    delete from app.rate_limits where janela_inicio < now() - interval '1 day';
  end if;
  return v_cont <= p_max;
end $$;

-- Usado para manter o projeto acordado (plano gratuito pausa por inatividade).
create function public.pub_ping() returns boolean
language sql stable security definer set search_path = '' as $$
  select true
$$;
