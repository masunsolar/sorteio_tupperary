"use server";

import { clienteServico } from "@/lib/supabase/server";
import { codigoErro, mensagemErro } from "@/lib/erros";
import { dentroDoLimite } from "@/lib/rate-limit";
import { primeiroErro, reservaSchema } from "@/lib/validacao";

export type ResultadoReserva =
  | { ok: true; token: string; codigo: string }
  | { ok: false; erro: string; indisponiveis?: number[] };

/**
 * Reserva números. Repare no que o navegador NÃO manda: preço, valor total,
 * status. Tudo isso é decidido no banco.
 */
export async function reservarAction(entrada: unknown): Promise<ResultadoReserva> {
  const v = reservaSchema.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeiroErro(v.error) };

  // Até 10 reservas a cada 10 minutos por IP (uma família pode reservar para várias pessoas).
  if (!(await dentroDoLimite("reservar", 10, 600))) {
    return { ok: false, erro: mensagemErro({ message: "RATE_LIMIT" }) };
  }

  const { data, error } = await clienteServico().rpc("pub_reservar", {
    p_slug: v.data.slug,
    p_numeros: v.data.numeros,
    p_nome: v.data.nome,
    p_telefone: v.data.telefone,
  });

  if (error) {
    const codigo = codigoErro(error);
    if (codigo === "ERRO") console.error("pub_reservar", error.message);
    return {
      ok: false,
      erro: mensagemErro(error),
      indisponiveis:
        codigo === "NUMERO_INDISPONIVEL" && error.details
          ? error.details.split(",").map(Number).filter(Number.isInteger)
          : undefined,
    };
  }
  return { ok: true, token: data.token, codigo: data.codigo };
}
