-- =====================================================================
-- Número da Sorte — schema principal
--
-- Decisões de segurança (leia antes de mexer):
-- 1. As TABELAS ficam no schema privado "app", que NÃO é exposto pela API
--    do Supabase. Nenhum papel da API (anon, authenticated, service_role)
--    recebe permissão nelas. Além disso o RLS fica ligado e sem políticas,
--    então mesmo um GRANT acidental continuaria negando tudo.
-- 2. O acesso acontece só por FUNÇÕES no schema "public":
--      pub_*    -> executáveis apenas pela service_role (servidor Next.js)
--      admin_*  -> executáveis apenas por "authenticated" E a função confere
--                  se auth.uid() está em app.admins.
--    Assim, mesmo com a chave secreta (service_role) vazada, ninguém
--    confirma pagamento nem sorteia: isso exige o login da administradora.
-- 3. Regras críticas (número único, expiração, limite, sorteio) vivem aqui,
--    dentro de transações, e não no navegador nem no Node.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
revoke all on schema app from public;
revoke all on schema app from anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type app.status_rifa as enum ('rascunho', 'aberta', 'encerrada', 'sorteada');
create type app.status_reserva as enum ('pendente', 'aguardando', 'paga', 'recusada', 'expirada', 'liberada');
create type app.origem_reserva as enum ('site', 'manual');
create type app.tipo_pix as enum ('cpf', 'cnpj', 'email', 'telefone', 'aleatoria');

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table app.admins (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);

create table app.configuracoes (
  id                       smallint primary key default 1 check (id = 1),
  pix_tipo                 app.tipo_pix,
  pix_chave                text check (pix_chave is null or char_length(pix_chave) between 1 and 77),
  recebedor_nome           text check (recebedor_nome is null or char_length(recebedor_nome) between 1 and 25),
  recebedor_cidade         text check (recebedor_cidade is null or char_length(recebedor_cidade) between 1 and 15),
  whatsapp_contato         text check (whatsapp_contato is null or whatsapp_contato ~ '^55[0-9]{10,11}$'),
  minutos_reserva          int  not null default 30 check (minutos_reserva between 5 and 1440),
  max_pendentes_por_pessoa int  not null default 20 check (max_pendentes_por_pessoa between 1 and 500),
  atualizado_em            timestamptz not null default now()
);
insert into app.configuracoes (id) values (1);

create table app.rifas (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  titulo         text not null check (char_length(titulo) between 3 and 80),
  descricao      text check (descricao is null or char_length(descricao) <= 1000),
  total_numeros  int  not null check (total_numeros between 2 and 10000),
  preco_centavos int  not null check (preco_centavos between 1 and 10000000),
  fim_vendas     timestamptz not null,
  data_sorteio   timestamptz not null,
  link_live      text check (link_live is null or (char_length(link_live) <= 300 and link_live ~ '^https://[^[:space:]<>"''`]+$')),
  status         app.status_rifa not null default 'rascunho',
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  check (data_sorteio >= fim_vendas)
);

create table app.premios (
  id             uuid primary key default gen_random_uuid(),
  rifa_id        uuid not null references app.rifas (id) on delete cascade,
  colocacao      int  not null check (colocacao between 1 and 50),
  titulo         text not null check (char_length(titulo) between 2 and 80),
  descricao      text check (descricao is null or char_length(descricao) <= 300),
  valor_centavos int  check (valor_centavos is null or valor_centavos between 0 and 100000000),
  foto_path      text check (foto_path is null or foto_path ~ '^[a-z0-9/_-]{1,200}\.webp$'),
  unique (rifa_id, colocacao)
);

create table app.reservas (
  id                    uuid primary key default gen_random_uuid(),
  rifa_id               uuid not null references app.rifas (id) on delete restrict,
  codigo                text not null unique check (codigo ~ '^[A-Z0-9]{8}$'),
  nome                  text not null check (char_length(nome) between 2 and 60 and nome !~ '[[:cntrl:]<>]'),
  telefone              text check (telefone is null or telefone ~ '^55[0-9]{10,11}$'),
  token_hash            bytea not null unique,
  numeros               int[] not null,
  valor_centavos        int not null check (valor_centavos >= 0),
  status                app.status_reserva not null default 'pendente',
  origem                app.origem_reserva not null default 'site',
  expira_em             timestamptz,
  criado_em             timestamptz not null default now(),
  informou_pagamento_em timestamptz,
  confirmado_em         timestamptz,
  encerrado_em          timestamptz,
  check (status <> 'pendente' or expira_em is not null)
);
create index reservas_rifa_status_idx on app.reservas (rifa_id, status);
create index reservas_rifa_telefone_idx on app.reservas (rifa_id, telefone);

-- A TRAVA: só existe linha para número ocupado; a chave primária
-- (rifa_id, numero) impede, no próprio banco, dois donos para o mesmo número.
create table app.reserva_numeros (
  rifa_id    uuid not null references app.rifas (id) on delete cascade,
  numero     int  not null check (numero >= 1),
  reserva_id uuid not null references app.reservas (id) on delete cascade,
  primary key (rifa_id, numero)
);
create index reserva_numeros_reserva_idx on app.reserva_numeros (reserva_id);

create table app.sorteios (
  id                   uuid primary key default gen_random_uuid(),
  rifa_id              uuid not null references app.rifas (id) on delete restrict,
  premio_id            uuid not null unique references app.premios (id) on delete restrict,
  numero               int  not null,
  reserva_id           uuid not null references app.reservas (id) on delete restrict,
  ganhador_nome_curto  text not null,
  qtd_concorrentes     int  not null,
  numeros_concorrentes int[] not null,
  hash_lista           text not null,
  sorteado_por         uuid,
  sorteado_em          timestamptz not null default now(),
  unique (rifa_id, numero)
);

create table app.auditoria (
  id         bigint generated always as identity primary key,
  ator       uuid,
  acao       text not null,
  rifa_id    uuid,
  reserva_id uuid,
  detalhes   jsonb,
  em         timestamptz not null default now()
);

create table app.rate_limits (
  chave         text not null,
  janela_inicio timestamptz not null,
  contador      int not null default 0,
  primary key (chave, janela_inicio)
);

-- RLS ligado em tudo, sem políticas: nega por padrão.
alter table app.admins          enable row level security;
alter table app.configuracoes   enable row level security;
alter table app.rifas           enable row level security;
alter table app.premios         enable row level security;
alter table app.reservas        enable row level security;
alter table app.reserva_numeros enable row level security;
alter table app.sorteios        enable row level security;
alter table app.auditoria       enable row level security;
alter table app.rate_limits     enable row level security;

-- ---------------------------------------------------------------------
-- Gatilhos de integridade
-- ---------------------------------------------------------------------

-- Sorteio é imutável: nem UPDATE nem DELETE, para ninguém (nem o dono).
create function app.tg_sorteio_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'SORTEIO_IMUTAVEL' using detail = 'Resultados de sorteio não podem ser alterados nem apagados.';
end $$;

create trigger sorteio_imutavel
  before update or delete on app.sorteios
  for each row execute function app.tg_sorteio_imutavel();

create trigger sorteio_sem_truncate
  before truncate on app.sorteios
  for each statement execute function app.tg_sorteio_imutavel();

-- Número precisa existir na cartela.
create function app.tg_numero_na_faixa() returns trigger
language plpgsql set search_path = '' as $$
declare v_total int;
begin
  select total_numeros into v_total from app.rifas where id = new.rifa_id;
  if new.numero < 1 or new.numero > v_total then
    raise exception 'NUMERO_FORA_DA_FAIXA' using detail = format('Número %s fora de 1..%s', new.numero, v_total);
  end if;
  return new;
end $$;

create trigger numero_na_faixa
  before insert or update on app.reserva_numeros
  for each row execute function app.tg_numero_na_faixa();

-- ---------------------------------------------------------------------
-- Funções auxiliares (privadas, schema app)
-- ---------------------------------------------------------------------

-- "valéria   gama" -> "Valéria G."
create function app.nome_curto(p text) returns text
language sql immutable set search_path = '' as $$
  with partes as (
    select regexp_split_to_array(btrim(regexp_replace(coalesce(p, ''), '[[:space:]]+', ' ', 'g')), ' ') as a
  )
  select case
    when a[1] = '' then ''
    when array_length(a, 1) = 1 then initcap(a[1])
    else initcap(a[1]) || ' ' || upper(left(a[array_length(a, 1)], 1)) || '.'
  end
  from partes
$$;

create function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and exists (select 1 from app.admins where user_id = auth.uid())
$$;

create function app.assert_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_admin() then
    raise exception 'NAO_AUTORIZADO' using errcode = '42501', detail = 'Acesso restrito à administração.';
  end if;
end $$;

-- Inteiro uniforme em [0, n) com bytes criptográficos e rejection sampling
-- (evita o viés do "%" quando 2^32 não é múltiplo de n).
create function app.random_int(n int) returns int
language plpgsql volatile set search_path = '' as $$
declare
  v_lim bigint;
  v     bigint;
begin
  if n is null or n < 1 then
    raise exception 'random_int: n inválido';
  end if;
  v_lim := 4294967296 - (4294967296 % n);
  loop
    v := ('x' || lpad(encode(extensions.gen_random_bytes(4), 'hex'), 16, '0'))::bit(64)::bigint;
    exit when v < v_lim;
  end loop;
  return (v % n)::int;
end $$;

-- Código humano da reserva (8 caracteres, sem 0/O/1/I). 256 é múltiplo de 32,
-- então "byte % 32" é uniforme.
create function app.gerar_codigo() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea := extensions.gen_random_bytes(8);
  r text := '';
begin
  for i in 0..7 loop
    r := r || substr(alfabeto, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return r;
end $$;

-- Token secreto do link "meus números": 32 bytes aleatórios em base64url.
create function app.gerar_token() returns text
language sql volatile set search_path = '' as $$
  select rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=')
$$;

create function app.hash_token(p text) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.digest(convert_to(coalesce(p, ''), 'UTF8'), 'sha256')
$$;

-- Status "efetivo": pendente vencida conta como expirada, mesmo antes da limpeza.
create function app.status_efetivo(p_status app.status_reserva, p_expira timestamptz) returns text
language sql stable set search_path = '' as $$
  select case
    when p_status = 'pendente' and p_expira <= now() then 'expirada'
    else p_status::text
  end
$$;

create function app.reserva_ativa(p_status app.status_reserva, p_expira timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_status in ('aguardando', 'paga') or (p_status = 'pendente' and p_expira > now())
$$;

-- Libera números de reservas pendentes vencidas (expiração "preguiçosa" +
-- chamada periódica pelo pg_cron).
create function app.expirar_reservas(p_rifa uuid default null) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare v_qtd int;
begin
  with vencidas as (
    update app.reservas
       set status = 'expirada', encerrado_em = now()
     where status = 'pendente'
       and expira_em <= now()
       and (p_rifa is null or rifa_id = p_rifa)
    returning id
  ), apagados as (
    delete from app.reserva_numeros rn
     using vencidas v
     where rn.reserva_id = v.id
    returning 1
  )
  select count(*) into v_qtd from vencidas;
  return v_qtd;
end $$;

create function app.auditar(p_acao text, p_rifa uuid, p_reserva uuid, p_detalhes jsonb) returns void
language sql volatile security definer set search_path = '' as $$
  insert into app.auditoria (ator, acao, rifa_id, reserva_id, detalhes)
  values (auth.uid(), p_acao, p_rifa, p_reserva, p_detalhes)
$$;

create function app.sorteio_iniciado(p_rifa uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from app.sorteios where rifa_id = p_rifa)
$$;

-- Normaliza e valida a lista de números pedida.
create function app.validar_numeros(p_numeros int[], p_total int, p_max int) returns int[]
language plpgsql immutable set search_path = '' as $$
declare v int[];
begin
  if p_numeros is null or coalesce(array_length(p_numeros, 1), 0) = 0 then
    raise exception 'NUMEROS_INVALIDOS' using detail = 'Escolha pelo menos um número.';
  end if;
  select array_agg(n order by n) into v from (select distinct unnest(p_numeros) n) s;
  if array_length(v, 1) <> array_length(p_numeros, 1) then
    raise exception 'NUMEROS_INVALIDOS' using detail = 'Números repetidos.';
  end if;
  if exists (select 1 from unnest(v) n where n is null or n < 1 or n > p_total) then
    raise exception 'NUMEROS_INVALIDOS' using detail = format('Os números vão de 1 a %s.', p_total);
  end if;
  if p_max is not null and array_length(v, 1) > p_max then
    raise exception 'LIMITE_PENDENTES' using detail = format('Máximo de %s números por pessoa.', p_max);
  end if;
  return v;
end $$;

create function app.validar_nome(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(regexp_replace(coalesce(p, ''), '[[:space:]]+', ' ', 'g'));
begin
  if char_length(v) < 2 or char_length(v) > 60 or v ~ '[[:cntrl:]<>]' then
    raise exception 'NOME_INVALIDO' using detail = 'Informe um nome entre 2 e 60 letras.';
  end if;
  return v;
end $$;

create function app.validar_telefone(p text, p_obrigatorio boolean) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p = '' then
    if p_obrigatorio then
      raise exception 'TELEFONE_INVALIDO' using detail = 'Informe o WhatsApp com DDD.';
    end if;
    return null;
  end if;
  if p !~ '^55[0-9]{10,11}$' then
    raise exception 'TELEFONE_INVALIDO' using detail = 'Informe o WhatsApp com DDD.';
  end if;
  return p;
end $$;
