"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";

/**
 * Guarda NESTE celular os links "meus números" já criados, para a pessoa
 * achar de novo sem precisar procurar a mensagem.
 */
export interface ReservaLocal {
  slug: string;
  token: string;
  codigo: string;
  numeros: number[];
  em: number;
}

const CHAVE = "numero-da-sorte:reservas";
const EVENTO = "reservas-locais";

function ler(): ReservaLocal[] {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) ?? "[]");
    return Array.isArray(v) ? v.filter((r) => typeof r?.token === "string" && /^[A-Za-z0-9_-]{43}$/.test(r.token)) : [];
  } catch {
    return [];
  }
}

export function salvarReservaLocal(r: ReservaLocal) {
  const lista = [r, ...ler().filter((x) => x.token !== r.token)].slice(0, 30);
  localStorage.setItem(CHAVE, JSON.stringify(lista));
  window.dispatchEvent(new Event(EVENTO));
}

let cache: { raw: string | null; lista: ReservaLocal[] } = { raw: null, lista: [] };
function snapshot(): ReservaLocal[] {
  const raw = localStorage.getItem(CHAVE);
  if (raw !== cache.raw) cache = { raw, lista: ler() };
  return cache.lista;
}
function assinar(cb: () => void) {
  window.addEventListener(EVENTO, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENTO, cb);
    window.removeEventListener("storage", cb);
  };
}
const vazio: ReservaLocal[] = [];

export function MinhasReservas({ slug }: { slug: string }) {
  const lista = useSyncExternalStore(assinar, snapshot, () => vazio).filter((r) => r.slug === slug);
  if (!lista.length) return null;
  return (
    <section className="rounded-3xl bg-roxo-100 p-4 ring-1 ring-roxo-200">
      <h2 className="font-titulo text-lg font-bold text-roxo-800">Suas reservas neste celular</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {lista.map((r) => (
          <li key={r.token}>
            <Link href={`/meus/${r.token}`} className="flex min-h-12 items-center justify-between rounded-2xl bg-white px-4 py-2 font-semibold text-roxo-800 shadow-sm">
              <span>
                Nº {r.numeros.join(", ")} <span className="text-xs text-roxo-900/60">· {r.codigo}</span>
              </span>
              <span aria-hidden>→</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
