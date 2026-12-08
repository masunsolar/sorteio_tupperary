import { readFileSync } from "node:fs";
/**
 * Utilitários dos testes de banco. Rodam contra o Supabase LOCAL
 * (`npx supabase start`). Os valores padrão abaixo são as chaves públicas
 * de demonstração do Supabase local — não são segredos de produção.
 */
import { Pool, type PoolClient } from "pg";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

export const DB_URL = process.env.TEST_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
export const API_URL = process.env.TEST_SUPABASE_URL ?? "http://127.0.0.1:54321";
export const ANON_KEY = process.env.TEST_SUPABASE_PUBLISHABLE_KEY ?? lerEnvLocal("SUPABASE_PUBLISHABLE_KEY");
export const SECRET_KEY = process.env.TEST_SUPABASE_SECRET_KEY ?? lerEnvLocal("SUPABASE_SECRET_KEY");

export const pool = new Pool({ connectionString: DB_URL, max: 80 });

export type PgErr = { code?: string; message: string; detail?: string };

/** Executa uma função como um papel da API (simula o PostgREST). */
export async function asRole<T = unknown>(
  role: "anon" | "authenticated" | "service_role",
  sql: string,
  params: unknown[] = [],
  sub?: string,
  client?: PoolClient,
): Promise<T> {
  const c = client ?? (await pool.connect());
  try {
    await c.query("begin");
    await c.query(`select set_config('role', $1, true)`, [role]);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ role, ...(sub ? { sub } : {}) }),
    ]);
    const res = await c.query(sql, params);
    await c.query("commit");
    return res.rows[0] ? (Object.values(res.rows[0])[0] as T) : (undefined as T);
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    if (!client) c.release();
  }
}

export const svc = <T = unknown>(sql: string, params: unknown[] = []) => asRole<T>("service_role", sql, params);

export async function admin<T = unknown>(sql: string, params: unknown[] = []): Promise<T> {
  const id = await adminUserId();
  return asRole<T>("authenticated", sql, params, id);
}

/** Captura o erro de uma promessa (falha o teste se não houver erro). */
export async function erro(p: Promise<unknown>): Promise<PgErr> {
  try {
    await p;
  } catch (e) {
    return e as PgErr;
  }
  throw new Error("Esperava erro, mas a operação foi aceita");
}

// ---------------------------------------------------------------------
// Usuários de teste (criados via API de Auth real do Supabase local)
// ---------------------------------------------------------------------
export const ADMIN_EMAIL = "admin-teste@exemplo.com";
export const ADMIN_SENHA = "SenhaForte123";
export const COMUM_EMAIL = "comum-teste@exemplo.com";
export const COMUM_SENHA = "SenhaForte123";

let _adminId: string | undefined;
let _comumId: string | undefined;

export function serviceClient(): SupabaseClient {
  return createClient(API_URL, SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
export function anonClient(): SupabaseClient {
  return createClient(API_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function garantirUsuario(email: string, senha: string): Promise<string> {
  const { rows } = await pool.query("select id from auth.users where email = $1", [email]);
  if (rows[0]) return rows[0].id;
  const { data, error } = await serviceClient().auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw error;
  return data.user.id;
}

export async function adminUserId(): Promise<string> {
  if (_adminId) return _adminId;
  _adminId = await garantirUsuario(ADMIN_EMAIL, ADMIN_SENHA);
  await pool.query("insert into app.admins (user_id) values ($1) on conflict do nothing", [_adminId]);
  return _adminId;
}

export async function comumUserId(): Promise<string> {
  if (_comumId) return _comumId;
  _comumId = await garantirUsuario(COMUM_EMAIL, COMUM_SENHA);
  return _comumId;
}

export async function loginClient(email: string, senha: string): Promise<SupabaseClient> {
  const c = anonClient();
  const { error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) throw error;
  return c;
}

// ---------------------------------------------------------------------
// Fábricas
// ---------------------------------------------------------------------
export async function configurarPix(over: Record<string, unknown> = {}) {
  await pool.query(
    `update app.configuracoes set pix_tipo='telefone', pix_chave='+5518981242910',
       recebedor_nome='ARYADNE FROIO', recebedor_cidade='PRESIDENTE PRU',
       minutos_reserva=$1, max_pendentes_por_pessoa=$2 where id=1`,
    [over.minutos ?? 30, over.max ?? 20],
  );
}

export function slugUnico(prefixo = "t") {
  return `${prefixo}-${randomBytes(5).toString("hex")}`;
}

/** Cria rifa ABERTA com N prêmios diretamente no banco (como superusuário). */
export async function criarRifa(opts: { total?: number; preco?: number; premios?: number; status?: string } = {}) {
  const slug = slugUnico();
  const { rows } = await pool.query(
    `insert into app.rifas (slug, titulo, total_numeros, preco_centavos, fim_vendas, data_sorteio, status)
     values ($1, 'Rifa de teste', $2, $3, now() + interval '7 days', now() + interval '8 days', $4)
     returning id`,
    [slug, opts.total ?? 60, opts.preco ?? 1000, opts.status ?? "aberta"],
  );
  const id: string = rows[0].id;
  const premios: string[] = [];
  for (let i = 1; i <= (opts.premios ?? 5); i++) {
    const r = await pool.query(
      `insert into app.premios (rifa_id, colocacao, titulo, valor_centavos) values ($1, $2, $3, $4) returning id`,
      [id, i, `Prêmio ${i}`, 10000 * i],
    );
    premios.push(r.rows[0].id);
  }
  return { id, slug, premios };
}

export function telefone(i: number) {
  return `5518${String(900000000 + i).padStart(9, "0")}`;
}

export async function reservar(slug: string, numeros: number[], tel = telefone(1), nome = "Maria da Silva") {
  return svc<{ codigo: string; token: string; valor_centavos: number; numeros: number[] }>(
    "select public.pub_reservar($1, $2, $3, $4)",
    [slug, numeros, nome, tel],
  );
}

export async function encerrarVendas(rifaId: string) {
  await pool.query(
    "update app.rifas set fim_vendas = now() - interval '1 minute', data_sorteio = now() where id = $1",
    [rifaId],
  );
}

export async function pagar(token: string) {
  const { rows } = await pool.query("select id from app.reservas where token_hash = app.hash_token($1)", [token]);
  await admin("select public.admin_confirmar_pagamento($1)", [rows[0].id]);
  return rows[0].id as string;
}

/** Lê uma variável do .env.local (as chaves locais vêm de `npx supabase status -o env`). */
function lerEnvLocal(nome: string): string {
  const linha = readFileSync(".env.local", "utf8").split("\n").find((l) => l.startsWith(nome + "="));
  if (!linha) throw new Error(`${nome} não está no .env.local (veja o README).`);
  return linha.slice(nome.length + 1).trim().replace(/^"|"$/g, "");
}
