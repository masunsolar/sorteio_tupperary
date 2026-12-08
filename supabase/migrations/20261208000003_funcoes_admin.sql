-- =====================================================================
-- Funções de administração. Executáveis só por "authenticated" e cada uma
-- começa com app.assert_admin(): sem login de admin, nada acontece.
-- =====================================================================

create function public.admin_eu() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('admin', app.is_admin())
$$;

-- ---------------------------------------------------------------------
-- Configurações
-- ---------------------------------------------------------------------
create function public.admin_config() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c app.configuracoes;
begin
  perform app.assert_admin();
  select * into c from app.configuracoes where id = 1;
  return to_jsonb(c) - 'id';
end $$;

create function public.admin_salvar_config(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.assert_admin();
  update app.configuracoes set
    pix_tipo                 = (p->>'pix_tipo')::app.tipo_pix,
    pix_chave                = nullif(p->>'pix_chave', ''),
    recebedor_nome           = nullif(p->>'recebedor_nome', ''),
    recebedor_cidade         = nullif(p->>'recebedor_cidade', ''),
    whatsapp_contato         = nullif(p->>'whatsapp_contato', ''),
    minutos_reserva          = coalesce((p->>'minutos_reserva')::int, minutos_reserva),
    max_pendentes_por_pessoa = coalesce((p->>'max_pendentes_por_pessoa')::int, max_pendentes_por_pessoa),
    atualizado_em            = now()
  where id = 1;
  perform app.auditar('config_salva', null, null, p - 'pix_chave');
end $$;

-- ---------------------------------------------------------------------
-- Rifas e prêmios
-- ---------------------------------------------------------------------
create function public.admin_rifas() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_admin();
  return coalesce((
    select jsonb_agg(x order by x.criado_em desc) from (
      select r.id, r.slug, r.titulo, r.status, r.fim_vendas, r.data_sorteio,
             r.total_numeros, r.preco_centavos, r.criado_em,
             count(rn.numero) filter (where rv.status = 'paga')::int as pagos,
             count(rn.numero) filter (where rv.status = 'aguardando')::int as aguardando,
             count(rn.numero) filter (where rv.status = 'pendente' and rv.expira_em > now())::int as pendentes,
             coalesce((select sum(x.valor_centavos) from app.reservas x
                        where x.rifa_id = r.id and x.status = 'paga'), 0)::bigint as arrecadado_centavos
        from app.rifas r
        left join app.reserva_numeros rn on rn.rifa_id = r.id
        left join app.reservas rv on rv.id = rn.reserva_id
       group by r.id
    ) x), '[]'::jsonb);
end $$;

create function public.admin_rifa(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r app.rifas;
begin
  perform app.assert_admin();
  select * into r from app.rifas where id = p_id;
  if not found then
    return null;
  end if;
  return to_jsonb(r) || jsonb_build_object(
    'premios', coalesce((
      select jsonb_agg(to_jsonb(p) || jsonb_build_object(
               'sorteado', exists (select 1 from app.sorteios s where s.premio_id = p.id))
             order by p.colocacao)
        from app.premios p where p.rifa_id = r.id), '[]'::jsonb),
    'tem_reservas', exists (select 1 from app.reservas x where x.rifa_id = r.id),
    'sorteio_iniciado', app.sorteio_iniciado(r.id),
    'maior_numero_ocupado', (select max(numero) from app.reserva_numeros where rifa_id = r.id)
  );
end $$;

create function public.admin_salvar_rifa(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  r        app.rifas;
  v_id     uuid := (p->>'id')::uuid;
  v_total  int  := (p->>'total_numeros')::int;
  v_preco  int  := (p->>'preco_centavos')::int;
  v_maior  int;
  v_tem_reservas boolean;
begin
  perform app.assert_admin();

  if v_id is null then
    insert into app.rifas (slug, titulo, descricao, total_numeros, preco_centavos, fim_vendas, data_sorteio, link_live)
    values (p->>'slug', p->>'titulo', nullif(p->>'descricao', ''), v_total, v_preco,
            (p->>'fim_vendas')::timestamptz, (p->>'data_sorteio')::timestamptz, nullif(p->>'link_live', ''))
    returning id into v_id;
    perform app.auditar('rifa_criada', v_id, null, p);
    return v_id;
  end if;

  select * into r from app.rifas where id = v_id for update;
  if not found then
    raise exception 'RIFA_NAO_ENCONTRADA';
  end if;

  v_tem_reservas := exists (select 1 from app.reservas x where x.rifa_id = r.id);

  if r.status = 'sorteada' or app.sorteio_iniciado(r.id) then
    -- Depois do sorteio, só descrição e link da live podem mudar.
    update app.rifas set descricao = nullif(p->>'descricao', ''), link_live = nullif(p->>'link_live', ''),
           atualizado_em = now() where id = r.id;
    perform app.auditar('rifa_editada', r.id, null, p);
    return r.id;
  end if;

  if v_tem_reservas and v_preco <> r.preco_centavos then
    raise exception 'PRECO_TRAVADO' using detail = 'O preço não pode mudar depois da primeira reserva.';
  end if;
  if r.status <> 'rascunho' and (p->>'slug') <> r.slug then
    raise exception 'SLUG_TRAVADO' using detail = 'O endereço não pode mudar depois de publicada (os links já foram divulgados).';
  end if;
  select max(numero) into v_maior from app.reserva_numeros where rifa_id = r.id;
  if v_maior is not null and v_total < v_maior then
    raise exception 'TOTAL_INVALIDO' using detail = format('Já existe reserva no número %s.', v_maior);
  end if;

  update app.rifas set
    slug = p->>'slug', titulo = p->>'titulo', descricao = nullif(p->>'descricao', ''),
    total_numeros = v_total, preco_centavos = v_preco,
    fim_vendas = (p->>'fim_vendas')::timestamptz, data_sorteio = (p->>'data_sorteio')::timestamptz,
    link_live = nullif(p->>'link_live', ''), atualizado_em = now()
  where id = r.id;
  perform app.auditar('rifa_editada', r.id, null, p);
  return r.id;
end $$;

create function public.admin_mudar_status_rifa(p_id uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r   app.rifas;
  cfg app.configuracoes;
  v_novo app.status_rifa;
begin
  perform app.assert_admin();
  if p_status not in ('rascunho', 'aberta', 'encerrada') then
    raise exception 'STATUS_INVALIDO' using detail = 'Status inválido.';
  end if;
  v_novo := p_status::app.status_rifa;
  select * into r from app.rifas where id = p_id for update;
  if not found then
    raise exception 'RIFA_NAO_ENCONTRADA';
  end if;
  if r.status = 'sorteada' or app.sorteio_iniciado(r.id) then
    raise exception 'SORTEIO_INICIADO' using detail = 'O sorteio já começou; a rifa não pode mudar de status.';
  end if;

  if v_novo = 'aberta' then
    if not exists (select 1 from app.premios where rifa_id = r.id) then
      raise exception 'SEM_PREMIOS' using detail = 'Cadastre pelo menos um prêmio antes de abrir.';
    end if;
    select * into cfg from app.configuracoes where id = 1;
    if cfg.pix_chave is null or cfg.recebedor_nome is null or cfg.recebedor_cidade is null then
      raise exception 'PIX_NAO_CONFIGURADO' using detail = 'Configure o Pix antes de abrir a rifa.';
    end if;
    if r.fim_vendas <= now() then
      raise exception 'DATA_INVALIDA' using detail = 'A data de encerramento já passou.';
    end if;
  elsif v_novo = 'rascunho' then
    if exists (select 1 from app.reservas where rifa_id = r.id) then
      raise exception 'TEM_RESERVAS' using detail = 'Rifa com reservas não volta para rascunho.';
    end if;
  end if;

  update app.rifas set status = v_novo, atualizado_em = now() where id = r.id;
  perform app.auditar('rifa_status', r.id, null, jsonb_build_object('de', r.status, 'para', v_novo));
end $$;

create function public.admin_excluir_rifa(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare r app.rifas;
begin
  perform app.assert_admin();
  select * into r from app.rifas where id = p_id for update;
  if not found then
    return;
  end if;
  if r.status <> 'rascunho' or exists (select 1 from app.reservas where rifa_id = r.id) then
    raise exception 'TEM_RESERVAS' using detail = 'Só é possível excluir rascunhos sem reservas.';
  end if;
  delete from app.rifas where id = r.id;
  perform app.auditar('rifa_excluida', r.id, null, jsonb_build_object('slug', r.slug));
end $$;

create function public.admin_salvar_premio(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id   uuid := (p->>'id')::uuid;
  v_rifa uuid := (p->>'rifa_id')::uuid;
  pr     app.premios;
begin
  perform app.assert_admin();
  if v_id is not null then
    select * into pr from app.premios where id = v_id for update;
    if not found then
      raise exception 'PREMIO_NAO_ENCONTRADO';
    end if;
    v_rifa := pr.rifa_id;
  end if;
  if app.sorteio_iniciado(v_rifa) then
    raise exception 'SORTEIO_INICIADO' using detail = 'Prêmios não podem mudar depois que o sorteio começou.';
  end if;

  if v_id is null then
    insert into app.premios (rifa_id, colocacao, titulo, descricao, valor_centavos, foto_path)
    values (v_rifa, (p->>'colocacao')::int, p->>'titulo', nullif(p->>'descricao', ''),
            (p->>'valor_centavos')::int, nullif(p->>'foto_path', ''))
    returning id into v_id;
  else
    update app.premios set
      colocacao = (p->>'colocacao')::int, titulo = p->>'titulo',
      descricao = nullif(p->>'descricao', ''), valor_centavos = (p->>'valor_centavos')::int,
      foto_path = case when p ? 'foto_path' then nullif(p->>'foto_path', '') else foto_path end
    where id = v_id;
  end if;
  perform app.auditar('premio_salvo', v_rifa, null, p);
  return v_id;
end $$;

create function public.admin_remover_premio(p_id uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare pr app.premios;
begin
  perform app.assert_admin();
  select * into pr from app.premios where id = p_id for update;
  if not found then
    return null;
  end if;
  if app.sorteio_iniciado(pr.rifa_id) then
    raise exception 'SORTEIO_INICIADO' using detail = 'Prêmios não podem mudar depois que o sorteio começou.';
  end if;
  delete from app.premios where id = p_id;
  perform app.auditar('premio_removido', pr.rifa_id, null, to_jsonb(pr));
  return pr.foto_path;
end $$;

-- ---------------------------------------------------------------------
-- Reservas
-- ---------------------------------------------------------------------
create function public.admin_reservas(p_rifa uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', rv.id, 'codigo', rv.codigo, 'nome', rv.nome, 'telefone', rv.telefone,
             'numeros', to_jsonb(rv.numeros), 'valor_centavos', rv.valor_centavos,
             'status', app.status_efetivo(rv.status, rv.expira_em), 'origem', rv.origem,
             'expira_em', rv.expira_em, 'criado_em', rv.criado_em,
             'informou_pagamento_em', rv.informou_pagamento_em, 'confirmado_em', rv.confirmado_em,
             'ganhou', exists (select 1 from app.sorteios s where s.reserva_id = rv.id))
           order by rv.criado_em desc)
      from app.reservas rv where rv.rifa_id = p_rifa), '[]'::jsonb);
end $$;

create function public.admin_confirmar_pagamento(p_reserva uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  rv     app.reservas;
  r      app.rifas;
  v_qtd  int;
begin
  perform app.assert_admin();
  select * into rv from app.reservas where id = p_reserva;
  if not found then
    raise exception 'RESERVA_NAO_ENCONTRADA';
  end if;
  -- Trava a rifa primeiro (mesma ordem do sorteio) e depois a reserva.
  select * into r from app.rifas where id = rv.rifa_id for update;
  select * into rv from app.reservas where id = p_reserva for update;

  if app.sorteio_iniciado(r.id) then
    raise exception 'SORTEIO_INICIADO' using detail = 'O sorteio já começou; não é possível incluir pagamentos.';
  end if;
  if rv.status = 'paga' then
    return;
  end if;
  if rv.status not in ('pendente', 'aguardando', 'expirada') then
    raise exception 'STATUS_INVALIDO' using detail = 'Esta reserva foi cancelada.';
  end if;

  -- Reserva vencida só pode ser confirmada se ninguém pegou os números.
  select count(*) into v_qtd from app.reserva_numeros where reserva_id = rv.id;
  if v_qtd <> array_length(rv.numeros, 1) then
    if rv.status = 'expirada' or (rv.status = 'pendente' and rv.expira_em <= now()) then
      -- tenta recuperar os números que ainda estão livres
      perform app.expirar_reservas(r.id);
      insert into app.reserva_numeros (rifa_id, numero, reserva_id)
      select r.id, n, rv.id from unnest(rv.numeros) n order by n
      on conflict (rifa_id, numero) do nothing;
      select count(*) into v_qtd from app.reserva_numeros where reserva_id = rv.id;
    end if;
    if v_qtd <> array_length(rv.numeros, 1) then
      raise exception 'NUMEROS_PERDIDOS' using detail =
        'O prazo venceu e parte dos números já é de outra pessoa. Cancele e lance uma venda manual com outros números.';
    end if;
  end if;

  update app.reservas set status = 'paga', confirmado_em = now(), expira_em = null where id = rv.id;
  perform app.auditar('pagamento_confirmado', r.id, rv.id, jsonb_build_object('valor', rv.valor_centavos));
end $$;

-- Recusar (pagamento não encontrado) ou liberar (desistência) a reserva inteira.
create function public.admin_cancelar_reserva(p_reserva uuid, p_motivo text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  rv app.reservas;
  r  app.rifas;
begin
  perform app.assert_admin();
  if p_motivo not in ('recusada', 'liberada') then
    raise exception 'STATUS_INVALIDO';
  end if;
  select * into rv from app.reservas where id = p_reserva;
  if not found then
    raise exception 'RESERVA_NAO_ENCONTRADA';
  end if;
  select * into r from app.rifas where id = rv.rifa_id for update;
  select * into rv from app.reservas where id = p_reserva for update;

  if app.sorteio_iniciado(r.id) and rv.status = 'paga' then
    raise exception 'SORTEIO_INICIADO' using detail = 'Depois do início do sorteio, participantes pagos não podem ser removidos.';
  end if;
  if rv.status in ('recusada', 'liberada', 'expirada') then
    return;
  end if;

  delete from app.reserva_numeros where reserva_id = rv.id;
  update app.reservas set status = p_motivo::app.status_reserva, encerrado_em = now(), expira_em = null
   where id = rv.id;
  perform app.auditar('reserva_' || p_motivo, r.id, rv.id, jsonb_build_object('status_anterior', rv.status));
end $$;

-- Libera UM número de uma reserva (ex.: a pessoa desistiu de um deles).
create function public.admin_liberar_numero(p_reserva uuid, p_numero int) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  rv app.reservas;
  r  app.rifas;
  v_restantes int[];
begin
  perform app.assert_admin();
  select * into rv from app.reservas where id = p_reserva;
  if not found then
    raise exception 'RESERVA_NAO_ENCONTRADA';
  end if;
  select * into r from app.rifas where id = rv.rifa_id for update;
  select * into rv from app.reservas where id = p_reserva for update;

  if app.sorteio_iniciado(r.id) and rv.status = 'paga' then
    raise exception 'SORTEIO_INICIADO' using detail = 'Depois do início do sorteio, participantes pagos não podem ser removidos.';
  end if;
  if not (p_numero = any (rv.numeros)) then
    raise exception 'NUMEROS_INVALIDOS' using detail = 'Esse número não pertence a esta reserva.';
  end if;

  v_restantes := array_remove(rv.numeros, p_numero);
  delete from app.reserva_numeros where reserva_id = rv.id and numero = p_numero;

  if coalesce(array_length(v_restantes, 1), 0) = 0 then
    update app.reservas set status = 'liberada', encerrado_em = now(), expira_em = null where id = rv.id;
  else
    update app.reservas set numeros = v_restantes,
           valor_centavos = array_length(v_restantes, 1) * r.preco_centavos
     where id = rv.id;
  end if;
  perform app.auditar('numero_liberado', r.id, rv.id, jsonb_build_object('numero', p_numero));
end $$;

-- Venda feita por fora (dinheiro, Pix direto etc.): já entra como paga.
create function public.admin_venda_manual(p_rifa uuid, p_numeros int[], p_nome text, p_telefone text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  r        app.rifas;
  v_nums   int[];
  v_nome   text;
  v_tel    text;
  v_token  text := app.gerar_token();
  v_codigo text;
  v_id     uuid;
  v_ins    int;
  v_pegos  int[];
begin
  perform app.assert_admin();
  select * into r from app.rifas where id = p_rifa for update;
  if not found then
    raise exception 'RIFA_NAO_ENCONTRADA';
  end if;
  if r.status not in ('aberta', 'encerrada') then
    raise exception 'VENDAS_ENCERRADAS' using detail = 'A rifa precisa estar aberta ou encerrada (antes do sorteio).';
  end if;
  if app.sorteio_iniciado(r.id) then
    raise exception 'SORTEIO_INICIADO' using detail = 'O sorteio já começou.';
  end if;

  v_nome := app.validar_nome(p_nome);
  v_tel  := app.validar_telefone(p_telefone, false);
  v_nums := app.validar_numeros(p_numeros, r.total_numeros, null);

  perform app.expirar_reservas(r.id);

  loop
    v_codigo := app.gerar_codigo();
    begin
      insert into app.reservas (rifa_id, codigo, nome, telefone, token_hash, numeros, valor_centavos,
                                status, origem, confirmado_em)
      values (r.id, v_codigo, v_nome, v_tel, app.hash_token(v_token), v_nums,
              array_length(v_nums, 1) * r.preco_centavos, 'paga', 'manual', now())
      returning id into v_id;
      exit;
    exception when unique_violation then
    end;
  end loop;

  insert into app.reserva_numeros (rifa_id, numero, reserva_id)
  select r.id, n, v_id from unnest(v_nums) n order by n
  on conflict (rifa_id, numero) do nothing;
  get diagnostics v_ins = row_count;
  if v_ins <> array_length(v_nums, 1) then
    select array_agg(n order by n) into v_pegos from unnest(v_nums) n
     where not exists (select 1 from app.reserva_numeros rn where rn.rifa_id = r.id and rn.numero = n and rn.reserva_id = v_id);
    raise exception 'NUMERO_INDISPONIVEL' using detail = array_to_string(v_pegos, ',');
  end if;

  perform app.auditar('venda_manual', r.id, v_id, jsonb_build_object('numeros', v_nums));
  return jsonb_build_object('codigo', v_codigo, 'token', v_token);
end $$;

-- Gera um novo link privado (o antigo para de funcionar).
create function public.admin_novo_link(p_reserva uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_token text := app.gerar_token();
begin
  perform app.assert_admin();
  update app.reservas set token_hash = app.hash_token(v_token) where id = p_reserva;
  if not found then
    raise exception 'RESERVA_NAO_ENCONTRADA';
  end if;
  perform app.auditar('novo_link', null, p_reserva, null);
  return v_token;
end $$;

-- ---------------------------------------------------------------------
-- Sorteio
-- ---------------------------------------------------------------------
create function public.admin_painel_sorteio(p_rifa uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r app.rifas;
begin
  perform app.assert_admin();
  select * into r from app.rifas where id = p_rifa;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'rifa', jsonb_build_object('id', r.id, 'slug', r.slug, 'titulo', r.titulo, 'status', r.status,
                               'fim_vendas', r.fim_vendas, 'data_sorteio', r.data_sorteio,
                               'total_numeros', r.total_numeros, 'link_live', r.link_live),
    'pode_sortear', (r.status = 'encerrada' or (r.status in ('aberta', 'sorteada') and now() >= r.fim_vendas)),
    'numeros_pagos', coalesce((
      select jsonb_agg(rn.numero order by rn.numero)
        from app.reserva_numeros rn join app.reservas rv on rv.id = rn.reserva_id
       where rn.rifa_id = r.id and rv.status = 'paga'), '[]'::jsonb),
    'aguardando_confirmacao', (
      select count(*) from app.reservas rv
       where rv.rifa_id = r.id and rv.status = 'aguardando')::int,
    'pendentes_ativas', (
      select count(*) from app.reservas rv
       where rv.rifa_id = r.id and rv.status = 'pendente' and rv.expira_em > now())::int,
    'premios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'colocacao', p.colocacao, 'titulo', p.titulo, 'foto_path', p.foto_path,
               'valor_centavos', p.valor_centavos,
               'resultado', (select jsonb_build_object('numero', s.numero, 'nome', s.ganhador_nome_curto,
                                                       'qtd_concorrentes', s.qtd_concorrentes,
                                                       'hash_lista', s.hash_lista, 'sorteado_em', s.sorteado_em)
                               from app.sorteios s where s.premio_id = p.id))
             order by p.colocacao)
        from app.premios p where p.rifa_id = r.id), '[]'::jsonb)
  );
end $$;

-- O sorteio de verdade: acontece aqui, uma única vez por prêmio.
create function public.admin_sortear(p_premio uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  pr        app.premios;
  r         app.rifas;
  v_lista   int[];
  v_n       int;
  v_idx     int;
  v_numero  int;
  v_reserva app.reservas;
  v_hash    text;
  v_nome    text;
begin
  perform app.assert_admin();

  select * into pr from app.premios where id = p_premio;
  if not found then
    raise exception 'PREMIO_NAO_ENCONTRADO';
  end if;

  -- FOR UPDATE na rifa: serializa sorteios simultâneos e bloqueia reservas/
  -- confirmações (que usam FOR SHARE/UPDATE) enquanto sorteia.
  select * into r from app.rifas where id = pr.rifa_id for update;

  if not (r.status = 'encerrada' or (r.status in ('aberta', 'sorteada') and now() >= r.fim_vendas)) then
    raise exception 'VENDAS_EM_ANDAMENTO' using detail = 'Encerre as vendas antes de sortear.';
  end if;
  if exists (select 1 from app.sorteios where premio_id = pr.id) then
    raise exception 'JA_SORTEADO' using detail = 'Este prêmio já foi sorteado. O resultado não pode ser refeito.';
  end if;

  -- Concorrem: números PAGOS que ainda não ganharam nada nesta rifa.
  select array_agg(rn.numero order by rn.numero) into v_lista
    from app.reserva_numeros rn join app.reservas rv on rv.id = rn.reserva_id
   where rn.rifa_id = r.id and rv.status = 'paga'
     and not exists (select 1 from app.sorteios s where s.rifa_id = r.id and s.numero = rn.numero);

  v_n := coalesce(array_length(v_lista, 1), 0);
  if v_n = 0 then
    raise exception 'SEM_CONCORRENTES' using detail = 'Não há números pagos disponíveis para este sorteio.';
  end if;

  v_idx    := app.random_int(v_n);
  v_numero := v_lista[v_idx + 1];
  v_hash   := encode(extensions.digest(convert_to(array_to_string(v_lista, ','), 'UTF8'), 'sha256'), 'hex');

  select rv.* into v_reserva
    from app.reserva_numeros rn join app.reservas rv on rv.id = rn.reserva_id
   where rn.rifa_id = r.id and rn.numero = v_numero;
  v_nome := app.nome_curto(v_reserva.nome);

  insert into app.sorteios (rifa_id, premio_id, numero, reserva_id, ganhador_nome_curto,
                            qtd_concorrentes, numeros_concorrentes, hash_lista, sorteado_por)
  values (r.id, pr.id, v_numero, v_reserva.id, v_nome, v_n, v_lista, v_hash, auth.uid());

  if r.status <> 'sorteada' then
    update app.rifas set status = case
        when (select count(*) from app.premios where rifa_id = r.id)
           = (select count(*) from app.sorteios where rifa_id = r.id) then 'sorteada'::app.status_rifa
        else 'encerrada'::app.status_rifa end,
      atualizado_em = now()
    where id = r.id;
  end if;

  perform app.auditar('sorteio', r.id, v_reserva.id,
    jsonb_build_object('premio', pr.id, 'numero', v_numero, 'concorrentes', v_n, 'hash', v_hash));

  return jsonb_build_object('numero', v_numero, 'nome', v_nome, 'colocacao', pr.colocacao,
                            'premio', pr.titulo, 'qtd_concorrentes', v_n, 'hash_lista', v_hash,
                            'numeros_concorrentes', to_jsonb(v_lista));
end $$;

-- LGPD: depois do sorteio, apaga telefones e reduz nomes.
create function public.admin_anonimizar_rifa(p_rifa uuid) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  r app.rifas;
  v_qtd int;
begin
  perform app.assert_admin();
  select * into r from app.rifas where id = p_rifa for update;
  if not found or r.status <> 'sorteada' then
    raise exception 'STATUS_INVALIDO' using detail = 'Só é possível anonimizar rifas já sorteadas.';
  end if;
  update app.reservas set telefone = null, nome = app.nome_curto(nome)
   where rifa_id = r.id and (telefone is not null or nome <> app.nome_curto(nome));
  get diagnostics v_qtd = row_count;
  perform app.auditar('anonimizada', r.id, null, jsonb_build_object('reservas', v_qtd));
  return v_qtd;
end $$;
