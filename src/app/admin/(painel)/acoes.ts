"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comoAdmin, falha, ou, type Resultado } from "@/lib/admin";
import { env } from "@/lib/env";
import { localParaIso } from "@/lib/formato";
import { processarFoto } from "@/lib/imagem";
import { normalizarChavePix, normalizarTelefone, type TipoChavePix } from "@/lib/pix";
import { configSchema, premioSchema, primeiroErro, reaisParaCentavos, rifaSchema, uuidSchema } from "@/lib/validacao";

const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

function id(v: unknown): string {
  const r = uuidSchema.safeParse(v);
  if (!r.success) falha("Identificador inválido.");
  return r.data;
}

// ------------------------------------------------------------------ Config
export async function salvarConfigAction(_: unknown, f: FormData): Promise<Resultado> {
  return comoAdmin(async (sb) => {
    const v = configSchema.safeParse(Object.fromEntries(f));
    if (!v.success) falha(primeiroErro(v.error));
    let chave: string;
    try {
      chave = normalizarChavePix(v.data.pix_tipo as TipoChavePix, v.data.pix_chave);
    } catch (e) {
      falha((e as Error).message);
    }
    let whats: string | null = null;
    if (v.data.whatsapp_contato) {
      whats = normalizarTelefone(v.data.whatsapp_contato);
      if (!whats) falha("WhatsApp de contato inválido.");
    }
    ou(await sb.rpc("admin_salvar_config", { p: { ...v.data, pix_chave: chave, whatsapp_contato: whats ?? "" } }));
    revalidatePath("/admin/config");
  });
}

// ------------------------------------------------------------------ Rifas
export async function salvarRifaAction(_: unknown, f: FormData): Promise<Resultado> {
  const r = await comoAdmin(async (sb) => {
    let fim: string, sorteio: string;
    try {
      fim = localParaIso(txt(f, "fim_vendas"));
      sorteio = localParaIso(txt(f, "data_sorteio"));
    } catch {
      falha("Preencha as datas corretamente.");
    }
    const v = rifaSchema.safeParse({
      id: txt(f, "id") || undefined,
      slug: txt(f, "slug"),
      titulo: txt(f, "titulo"),
      descricao: txt(f, "descricao"),
      total_numeros: txt(f, "total_numeros"),
      preco_centavos: reaisParaCentavos(txt(f, "preco")),
      fim_vendas: fim,
      data_sorteio: sorteio,
      link_live: txt(f, "link_live"),
    });
    if (!v.success) falha(primeiroErro(v.error));
    return ou(await sb.rpc("admin_salvar_rifa", { p: v.data })) as string;
  });
  if (r.ok && !txt(f, "id")) redirect(`/admin/rifas/${r.dados}`);
  if (r.ok) revalidatePath(`/admin/rifas/${r.dados}`);
  return r.ok ? { ok: true, msg: "Salvo!" } : r;
}

export async function mudarStatusAction(rifaId: string, status: string): Promise<Resultado> {
  return comoAdmin(async (sb) => {
    ou(await sb.rpc("admin_mudar_status_rifa", { p_id: id(rifaId), p_status: status }));
    revalidatePath(`/admin/rifas/${rifaId}`);
  });
}

export async function excluirRifaAction(rifaId: string, confirmacao?: string): Promise<Resultado> {
  const r = await comoAdmin(async (sb) => {
    const fotos = ou(
      await sb.rpc("admin_excluir_rifa", { p_id: id(rifaId), p_confirmacao: typeof confirmacao === "string" ? confirmacao.slice(0, 200) : null }),
    ) as string[] | null;
    // A rifa já foi apagada no banco; se apagar as fotos falhar, só sobram arquivos órfãos (sem dado pessoal).
    if (fotos?.length) await sb.storage.from("premios").remove(fotos);
  });
  if (r.ok) redirect("/admin");
  return r;
}

// ------------------------------------------------------------------ Prêmios
export async function salvarPremioAction(_: unknown, f: FormData): Promise<Resultado> {
  return comoAdmin(async (sb) => {
    const v = premioSchema.safeParse({
      id: txt(f, "id") || undefined,
      rifa_id: txt(f, "rifa_id"),
      colocacao: txt(f, "colocacao"),
      titulo: txt(f, "titulo"),
      descricao: txt(f, "descricao"),
      valor_centavos: reaisParaCentavos(txt(f, "valor") || "0"),
    });
    if (!v.success) falha(primeiroErro(v.error));

    const foto = f.get("foto");
    let foto_path: string | undefined;
    if (foto instanceof File && foto.size > 0) {
      const webp = await processarFoto(foto);
      foto_path = `${v.data.rifa_id}/${randomUUID()}.webp`;
      const up = await sb.storage.from("premios").upload(foto_path, webp, { contentType: "image/webp", upsert: false });
      if (up.error) falha("Não foi possível enviar a foto.");
    }
    const antiga = txt(f, "foto_antiga");
    ou(await sb.rpc("admin_salvar_premio", { p: { ...v.data, ...(foto_path ? { foto_path } : {}) } }));
    if (foto_path && antiga && /^[a-z0-9/_-]+\.webp$/.test(antiga)) await sb.storage.from("premios").remove([antiga]);
    revalidatePath(`/admin/rifas/${v.data.rifa_id}`);
  });
}

export async function removerPremioAction(premioId: string, rifaId: string): Promise<Resultado> {
  return comoAdmin(async (sb) => {
    const foto = ou(await sb.rpc("admin_remover_premio", { p_id: id(premioId) })) as string | null;
    if (foto) await sb.storage.from("premios").remove([foto]);
    revalidatePath(`/admin/rifas/${rifaId}`);
  });
}

// ------------------------------------------------------------------ Reservas
export async function confirmarPagamentoAction(reservaId: string): Promise<Resultado> {
  return comoAdmin(async (sb) => {
    ou(await sb.rpc("admin_confirmar_pagamento", { p_reserva: id(reservaId) }));
  });
}

export async function cancelarReservaAction(reservaId: string, motivo: "recusada" | "liberada"): Promise<Resultado> {
  return comoAdmin(async (sb) => {
    if (motivo !== "recusada" && motivo !== "liberada") falha("Motivo inválido.");
    ou(await sb.rpc("admin_cancelar_reserva", { p_reserva: id(reservaId), p_motivo: motivo }));
  });
}

export async function liberarNumeroAction(reservaId: string, numero: number): Promise<Resultado> {
  return comoAdmin(async (sb) => {
    if (!Number.isInteger(numero) || numero < 1) falha("Número inválido.");
    ou(await sb.rpc("admin_liberar_numero", { p_reserva: id(reservaId), p_numero: numero }));
  });
}

export async function novoLinkAction(reservaId: string): Promise<Resultado<string>> {
  return comoAdmin(async (sb) => {
    const token = ou(await sb.rpc("admin_novo_link", { p_reserva: id(reservaId) })) as string;
    return `${env.siteUrl}/meus/${token}`;
  });
}

export async function vendaManualAction(_: unknown, f: FormData): Promise<Resultado<string>> {
  return comoAdmin(async (sb) => {
    const rifaId = id(txt(f, "rifa_id"));
    const numeros = txt(f, "numeros")
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(Number);
    if (!numeros.length || numeros.some((n) => !Number.isInteger(n) || n < 1)) falha("Informe os números separados por vírgula.");
    const nome = txt(f, "nome").replace(/\s+/g, " ").trim();
    if (nome.length < 2 || nome.length > 60 || /[<>]/.test(nome)) falha("Informe o nome.");
    let tel: string | null = null;
    if (txt(f, "telefone").trim()) {
      tel = normalizarTelefone(txt(f, "telefone"));
      if (!tel) falha("WhatsApp inválido.");
    }
    const r = ou(await sb.rpc("admin_venda_manual", { p_rifa: rifaId, p_numeros: numeros, p_nome: nome, p_telefone: tel })) as { token: string };
    return `${env.siteUrl}/meus/${r.token}`;
  });
}

// ------------------------------------------------------------------ Sorteio
export interface ResultadoSorteio {
  numero: number;
  nome: string;
  colocacao: number;
  premio: string;
  qtd_concorrentes: number;
  hash_lista: string;
  numeros_concorrentes: number[];
}

export async function sortearAction(premioId: string): Promise<Resultado<ResultadoSorteio>> {
  return comoAdmin(async (sb) => ou(await sb.rpc("admin_sortear", { p_premio: id(premioId) })) as ResultadoSorteio);
}

export async function anonimizarAction(rifaId: string): Promise<Resultado<number>> {
  return comoAdmin(async (sb) => ou(await sb.rpc("admin_anonimizar_rifa", { p_rifa: id(rifaId) })) as number);
}
