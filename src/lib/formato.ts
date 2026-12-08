export const FUSO = "America/Sao_Paulo";

export function reais(centavos: number | null | undefined): string {
  return ((centavos ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function dataHora(iso: string | Date): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function dataExtenso(iso: string | Date): string {
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { timeZone: FUSO, weekday: "long", day: "2-digit", month: "long" });
  const hora = d.toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
  return `${dia}, às ${hora}`;
}

/** 7 -> "07" quando a cartela vai até 60; 7 -> "007" quando vai até 500. */
export function numeroFmt(n: number, total: number): string {
  return String(n).padStart(String(total).length, "0");
}

/** Converte "2026-12-20T20:00" (horário de Brasília, vindo do <input>) para ISO UTC. */
export function localParaIso(local: string): string {
  // Brasília não tem horário de verão desde 2019: UTC-3 fixo.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) throw new Error("Data inválida");
  return new Date(`${local}:00-03:00`).toISOString();
}

/** ISO -> "2026-12-20T20:00" em horário de Brasília (para preencher <input>). */
export function isoParaLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() - 3 * 3600_000);
  return d.toISOString().slice(0, 16);
}

/** Igual a app.nome_curto no banco: "valéria gama" -> "Valéria G." */
export function nomeCurto(nome: string): string {
  const p = nome.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!p.length) return "";
  const cap = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1).toLocaleLowerCase("pt-BR");
  return p.length === 1 ? cap(p[0]) : `${cap(p[0])} ${p[p.length - 1].charAt(0).toLocaleUpperCase("pt-BR")}.`;
}
