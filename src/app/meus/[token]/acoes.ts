"use server";

import { revalidatePath } from "next/cache";
import { clienteServico } from "@/lib/supabase/server";
import { mensagemErro } from "@/lib/erros";
import { dentroDoLimite } from "@/lib/rate-limit";
import { tokenSchema } from "@/lib/validacao";

export async function informarPagamentoAction(token: unknown): Promise<{ ok: boolean; erro?: string }> {
  const v = tokenSchema.safeParse(token);
  if (!v.success) return { ok: false, erro: "Link inválido." };
  if (!(await dentroDoLimite("ja-paguei", 20, 600))) {
    return { ok: false, erro: mensagemErro({ message: "RATE_LIMIT" }) };
  }
  const { error } = await clienteServico().rpc("pub_informar_pagamento", { p_token: v.data });
  if (error) return { ok: false, erro: mensagemErro(error) };
  revalidatePath(`/meus/${v.data}`);
  return { ok: true };
}
