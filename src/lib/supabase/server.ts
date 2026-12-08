import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

let _servico: SupabaseClient | undefined;

/**
 * Cliente com a chave secreta. Pelo desenho do banco, ele SÓ consegue
 * executar as funções pub_* (reservar, consultar, "já paguei").
 */
export function clienteServico(): SupabaseClient {
  _servico ??= createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  return _servico;
}

/**
 * Cliente com a sessão da administradora (cookies). As funções admin_*
 * rodam com o token dela e o banco confere se ela é admin.
 */
export async function clienteSessao(): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) store.set(name, value, options);
        } catch {
          // Em Server Components não dá para gravar cookies; o proxy renova a sessão.
        }
      },
    },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}

export function urlFoto(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${env.supabaseUrl}/storage/v1/object/public/premios/${path}`;
}
