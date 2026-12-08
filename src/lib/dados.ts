import "server-only";
import { clienteServico } from "@/lib/supabase/server";
import type { MinhaReserva, RifaPublica, RifaResumo } from "@/lib/tipos";
import { slugSchema, tokenSchema } from "@/lib/validacao";

/** Camada de acesso a dados públicos (Data Access Layer). */

export async function listarRifas(): Promise<RifaResumo[]> {
  const { data, error } = await clienteServico().rpc("pub_rifas");
  if (error) throw new Error("Falha ao carregar rifas");
  return data as RifaResumo[];
}

export async function buscarRifa(slug: string): Promise<RifaPublica | null> {
  if (!slugSchema.safeParse(slug).success) return null;
  const { data, error } = await clienteServico().rpc("pub_rifa", { p_slug: slug });
  if (error) throw new Error("Falha ao carregar rifa");
  return (data as RifaPublica) ?? null;
}

export async function buscarMinhaReserva(token: string): Promise<MinhaReserva | null> {
  if (!tokenSchema.safeParse(token).success) return null;
  const { data, error } = await clienteServico().rpc("pub_minha_reserva", { p_token: token });
  if (error) throw new Error("Falha ao carregar reserva");
  return (data as MinhaReserva) ?? null;
}
