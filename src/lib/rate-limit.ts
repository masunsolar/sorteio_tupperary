import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { env } from "@/lib/env";
import { clienteServico } from "@/lib/supabase/server";

/**
 * IP do cliente. Atrás de proxy (Vercel, Cloudflare, Caddy...), o IP real é o
 * que o ÚLTIMO proxy confiável anotou no X-Forwarded-For. Pegar o primeiro
 * item seria um erro: o próprio cliente pode forjá-lo.
 */
export async function ipCliente(): Promise<string> {
  const h = await headers();
  const xff = (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const n = env.proxiesConfiaveis;
  if (n > 0 && xff.length >= n) return xff[xff.length - n];
  return h.get("x-real-ip") ?? "desconhecido";
}

/** Nunca guardamos o IP puro: só um HMAC dele (LGPD). */
function hashIp(ip: string) {
  return createHmac("sha256", env.hashSalt).update(ip).digest("base64url").slice(0, 22);
}

/**
 * Devolve true se a ação pode seguir. Em caso de falha do banco, deixa passar
 * (as regras críticas continuam protegidas lá dentro).
 */
export async function dentroDoLimite(acao: string, max: number, janelaSeg: number): Promise<boolean> {
  const chave = `${acao}:${hashIp(await ipCliente())}`;
  const { data, error } = await clienteServico().rpc("pub_rate_limit", {
    p_chave: chave,
    p_max: max,
    p_janela_seg: janelaSeg,
  });
  if (error) {
    console.error("rate limit indisponível", error.message);
    return true;
  }
  return data === true;
}
