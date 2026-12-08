-- =====================================================================
-- Permissões explícitas. O Supabase concede EXECUTE em funções novas do
-- schema public para anon/authenticated/service_role por padrão; aqui
-- tiramos tudo e devolvemos só o necessário.
-- =====================================================================
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and (p.proname like 'pub\_%' or p.proname like 'admin\_%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname like 'pub\_%' then
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

-- Funções internas: ninguém da API executa diretamente.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app'
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
  end loop;
end $$;

-- As políticas do Storage precisam consultar se o usuário é admin.
grant usage on schema app to authenticated;
grant execute on function app.is_admin() to authenticated;

-- Funções novas no schema app nascem sem EXECUTE para PUBLIC.
alter default privileges in schema app revoke execute on functions from public;

-- =====================================================================
-- Storage: fotos dos prêmios. Leitura pública (URL direta), escrita só admin.
-- O servidor converte tudo para WebP antes de enviar.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('premios', 'premios', true, 5242880, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "premios_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'premios' and app.is_admin());

create policy "premios_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'premios' and app.is_admin())
  with check (bucket_id = 'premios' and app.is_admin());

create policy "premios_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'premios' and app.is_admin());

create policy "premios_admin_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'premios' and app.is_admin());

-- =====================================================================
-- pg_cron: limpa reservas vencidas a cada minuto. A regra NÃO depende
-- disso (a expiração também é "preguiçosa"), é só arrumação.
-- =====================================================================
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('expirar-reservas', '* * * * *', 'select app.expirar_reservas(null)');
exception when others then
  raise notice 'pg_cron indisponível (%); a expiração preguiçosa continua valendo.', sqlerrm;
end $$;
