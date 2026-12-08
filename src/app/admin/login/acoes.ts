"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { clienteSessao } from "@/lib/supabase/server";
import { dentroDoLimite } from "@/lib/rate-limit";

const schema = z.object({ email: z.string().trim().email().max(200), senha: z.string().min(1).max(200) });

export async function entrarAction(_: unknown, form: FormData): Promise<{ erro?: string }> {
  // 5 tentativas a cada 15 minutos por IP (além do limite do próprio Supabase Auth).
  if (!(await dentroDoLimite("login", 5, 900))) {
    return { erro: "Muitas tentativas. Aguarde 15 minutos." };
  }
  const v = schema.safeParse({ email: form.get("email"), senha: form.get("senha") });
  if (!v.success) return { erro: "E-mail ou senha incorretos." };

  const sb = await clienteSessao();
  const { error } = await sb.auth.signInWithPassword({ email: v.data.email, password: v.data.senha });
  if (error) return { erro: "E-mail ou senha incorretos." }; // mensagem genérica de propósito

  const { data: eu } = await sb.rpc("admin_eu");
  if (eu?.admin !== true) {
    await sb.auth.signOut();
    return { erro: "E-mail ou senha incorretos." };
  }
  redirect("/admin");
}

export async function sairAction() {
  const sb = await clienteSessao();
  await sb.auth.signOut();
  redirect("/admin/login");
}
