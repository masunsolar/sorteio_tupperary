import "server-only";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clienteSessao } from "@/lib/supabase/server";
import { mensagemErro, type ErroBanco } from "@/lib/erros";

/**
 * Confere, NO SERVIDOR, se quem chama é a administradora:
 * 1) getUser() valida o token com o servidor de autenticação (não confia no cookie);
 * 2) admin_eu() pergunta ao banco se esse usuário está na lista de admins.
 * Mesmo que isso falhasse, cada função admin_* confere de novo no banco.
 */
export async function sessaoAdmin(): Promise<SupabaseClient | null> {
  const sb = await clienteSessao();
  const { data } = await sb.auth.getUser();
  if (!data.user) return null;
  const { data: eu } = await sb.rpc("admin_eu");
  return eu?.admin === true ? sb : null;
}

/** Para páginas: manda ao login se não for admin. */
export async function exigirAdmin(): Promise<SupabaseClient> {
  const sb = await sessaoAdmin();
  if (!sb) redirect("/admin/login");
  return sb;
}

export type Resultado<T = void> = { ok: true; dados?: T; msg?: string } | { ok: false; erro: string };

/** Para server actions: executa só se for admin; erros viram mensagem amigável. */
export async function comoAdmin<T>(fn: (sb: SupabaseClient) => Promise<T>): Promise<Resultado<T>> {
  const sb = await sessaoAdmin();
  if (!sb) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  try {
    return { ok: true, dados: await fn(sb) };
  } catch (e) {
    const err = e as ErroBanco & { amigavel?: string };
    if (err.amigavel) return { ok: false, erro: err.amigavel };
    if (!/^[A-Z_]+$/.test(err.message ?? "")) console.error("ação admin", err.message);
    return { ok: false, erro: mensagemErro(err) };
  }
}

/** Lança o erro do Supabase (para cair no catch de comoAdmin). */
export function ou<T>(r: { data: T; error: ErroBanco | null }): T {
  if (r.error) throw r.error;
  return r.data;
}

export function falha(msg: string): never {
  throw Object.assign(new Error(msg), { amigavel: msg });
}
