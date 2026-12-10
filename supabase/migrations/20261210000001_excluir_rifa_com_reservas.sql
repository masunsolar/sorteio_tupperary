-- Permite excluir uma rifa (inclusive de teste) que já tem reservas,
-- desde que o sorteio NÃO tenha começado. Com reservas, exige digitar o título.
-- Rifa já sorteada nunca é apagada: o resultado é um registro permanente
-- (senão daria para apagar e "refazer" um sorteio).

drop function if exists public.admin_excluir_rifa(uuid);

create function public.admin_excluir_rifa(p_id uuid, p_confirmacao text default null)
returns text[]   -- caminhos das fotos dos prêmios, para o servidor apagar do Storage
language plpgsql volatile security definer set search_path = '' as $$
declare
  r       app.rifas;
  v_qtd   int;
  v_pagas int;
  v_fotos text[];
begin
  perform app.assert_admin();
  select * into r from app.rifas where id = p_id for update;
  if not found then
    raise exception 'RIFA_NAO_ENCONTRADA';
  end if;

  if r.status = 'sorteada' or exists (select 1 from app.sorteios s where s.rifa_id = r.id) then
    raise exception 'SORTEIO_INICIADO';
  end if;

  select count(*), count(*) filter (where status = 'paga')
    into v_qtd, v_pagas
    from app.reservas where rifa_id = r.id;

  if v_qtd > 0 and lower(btrim(coalesce(p_confirmacao, ''))) is distinct from lower(btrim(r.titulo)) then
    raise exception 'CONFIRMACAO_INVALIDA';
  end if;

  select coalesce(array_agg(foto_path) filter (where foto_path is not null), '{}')
    into v_fotos from app.premios where rifa_id = r.id;

  delete from app.reservas where rifa_id = r.id;   -- leva junto app.reserva_numeros
  delete from app.rifas where id = r.id;           -- leva junto app.premios

  perform app.auditar('rifa_excluida', r.id, null,
    jsonb_build_object('slug', r.slug, 'titulo', r.titulo, 'status', r.status,
                       'reservas', v_qtd, 'pagas', v_pagas));
  return v_fotos;
end $$;

revoke all on function public.admin_excluir_rifa(uuid, text) from public, anon, service_role;
grant execute on function public.admin_excluir_rifa(uuid, text) to authenticated;

-- admin_rifa passa a informar QUANTAS reservas existem (para o aviso de exclusão).
-- "create or replace" mantém a assinatura e as permissões que já existiam.
create or replace function public.admin_rifa(p_id uuid) returns jsonb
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
    'qtd_reservas', (select count(*) from app.reservas x where x.rifa_id = r.id),
    'sorteio_iniciado', app.sorteio_iniciado(r.id),
    'maior_numero_ocupado', (select max(numero) from app.reserva_numeros where rifa_id = r.id)
  );
end $$;
