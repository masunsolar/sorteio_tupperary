"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TextoBotao } from "@/components/Carregando";
import { Confete } from "@/components/Confete";
import { numeroFmt, reais } from "@/lib/formato";
import { mudarStatusAction, sortearAction, type ResultadoSorteio } from "../../../acoes";

interface PremioPainel {
  id: string; colocacao: number; titulo: string; foto_path: string | null; foto_url?: string | null; valor_centavos: number | null;
  resultado: { numero: number; nome: string; qtd_concorrentes: number; hash_lista: string; sorteado_em: string } | null;
}
export interface Painel {
  rifa: { id: string; slug: string; titulo: string; status: string; total_numeros: number; link_live: string | null };
  pode_sortear: boolean;
  numeros_pagos: number[];
  aguardando_confirmacao: number;
  pendentes_ativas: number;
  premios: PremioPainel[];
}

export function PalcoSorteio({ painel }: { painel: Painel }) {
  const router = useRouter();
  const total = painel.rifa.total_numeros;
  const proximo = painel.premios.find((p) => !p.resultado);
  const [escolhido, setEscolhido] = useState<string | undefined>(proximo?.id);
  const atual = painel.premios.find((p) => p.id === escolhido) ?? proximo;

  const [fase, setFase] = useState<"pronto" | "confirmar" | "girando" | "revelado">("pronto");
  const [visor, setVisor] = useState<number | null>(null);
  const [resultado, setResultado] = useState<ResultadoSorteio | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, iniciar] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Volta o botão de confirmação ao normal depois de 5 s
  useEffect(() => {
    if (fase !== "confirmar") return;
    const t = setTimeout(() => setFase("pronto"), 5000);
    return () => clearTimeout(t);
  }, [fase]);

  // Enquanto o servidor sorteia, a roleta já gira (só visual) — sem tela parada na live.
  // O número que vale continua sendo SÓ o que o servidor devolver.
  useEffect(() => {
    if (fase !== "girando" || resultado) return;
    const premiados = new Set(painel.premios.map((x) => x.resultado?.numero));
    const lista = painel.numeros_pagos.filter((n) => !premiados.has(n));
    if (!lista.length) return;
    const id = setInterval(() => setVisor(lista[Math.floor(Math.random() * lista.length)]), 60);
    return () => clearInterval(id);
  }, [fase, resultado, painel]);

  /** Anima a roleta passando pelos números concorrentes e PARA no resultado do servidor. */
  function animar(r: ResultadoSorteio) {
    const lista = r.numeros_concorrentes.length ? r.numeros_concorrentes : [r.numero];
    const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const passos = reduzido ? 1 : 46;
    let i = 0;
    const passo = () => {
      i++;
      if (i >= passos) {
        setVisor(r.numero);
        setFase("revelado");
        router.refresh();
        return;
      }
      setVisor(lista[Math.floor(Math.random() * lista.length)]);
      const t = i / passos; // 0 → 1: começa rápido, termina devagar
      timer.current = setTimeout(passo, 45 + 520 * t * t * t);
    };
    passo();
  }

  function sortear() {
    if (!atual) return;
    setErro(null);
    setFase("girando");
    setResultado(null);
    iniciar(async () => {
      const r = await sortearAction(atual.id);
      if (!r.ok) {
        setErro(r.erro);
        setFase("pronto");
        router.refresh();
        return;
      }
      setResultado(r.dados!);
      animar(r.dados!);
    });
  }

  function proximoPremio() {
    setFase("pronto");
    setVisor(null);
    setResultado(null);
    setEscolhido(painel.premios.find((p) => !p.resultado && p.id !== atual?.id)?.id);
  }

  const jaFeito = atual?.resultado && fase !== "revelado" && fase !== "girando";
  const mostrado = fase === "revelado" && resultado ? resultado : null;

  return (
    <div className="fundo-roxo -mx-4 -my-5 min-h-[calc(100dvh-52px)] px-4 py-5 text-white">
      {fase === "revelado" && <Confete />}
      <div className="mx-auto flex max-w-5xl flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/rifas/${painel.rifa.id}`} className="rounded-lg text-sm font-bold text-white/80 underline">← voltar</Link>
          <h1 className="mr-auto titulo-sorte text-3xl font-bold sm:text-4xl">{painel.rifa.titulo}</h1>
          <button type="button" onClick={() => document.documentElement.requestFullscreen?.()} className="min-h-11 rounded-xl bg-white/15 px-4 text-sm font-bold">
            ⛶ Tela cheia
          </button>
        </div>

        {!painel.pode_sortear && (
          <div className="rounded-3xl bg-white p-5 text-roxo-900">
            <p className="font-bold">As vendas ainda estão abertas. Encerre as vendas para liberar o sorteio.</p>
            <EncerrarBotao rifaId={painel.rifa.id} />
          </div>
        )}
        {painel.pode_sortear && (painel.aguardando_confirmacao > 0 || painel.pendentes_ativas > 0) && painel.premios.every((p) => !p.resultado) && (
          <p className="rounded-2xl bg-dourado-100 p-3 font-bold text-dourado-600">
            ⚠️ Atenção: {painel.aguardando_confirmacao} reserva(s) esperando você conferir o Pix e {painel.pendentes_ativas} sem pagamento.
            Elas <u>não</u> entram no sorteio. <Link className="underline" href={`/admin/rifas/${painel.rifa.id}/reservas`}>Conferir antes</Link>
          </p>
        )}

        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          {/* Palco */}
          <section className="flex flex-col items-center gap-5 rounded-[2rem] bg-white/10 p-5 text-center ring-1 ring-white/20 backdrop-blur">
            {atual ? (
              <>
                <div className="flex items-center gap-3">
                  {atual.foto_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={atual.foto_url} alt="" className="size-20 rounded-2xl object-cover ring-2 ring-white/40 sm:size-28" />
                  )}
                  <div className="text-left">
                    <p className="font-titulo text-2xl font-bold text-dourado-300">{atual.colocacao}º prêmio</p>
                    <p className="text-lg font-bold">{atual.titulo}</p>
                    {atual.valor_centavos ? <p className="text-sm text-white/80">{reais(atual.valor_centavos)}</p> : null}
                  </div>
                </div>

                <div
                  className={`grid aspect-square w-64 max-w-full place-items-center rounded-full bg-white text-roxo-800 shadow-[0_0_0_10px_rgba(255,210,122,0.5),0_20px_60px_rgba(0,0,0,0.35)] sm:w-80 ${fase === "pronto" && !jaFeito ? "pulsar" : ""}`}
                  aria-live="assertive"
                  aria-label={mostrado ? `Número sorteado: ${mostrado.numero}` : "Roleta"}
                >
                  <span className={`font-titulo text-8xl font-bold tabular-nums sm:text-9xl ${fase === "revelado" ? "surgir text-magenta-600" : ""}`}>
                    {jaFeito ? numeroFmt(atual.resultado!.numero, total) : visor !== null ? numeroFmt(visor, total) : "?"}
                  </span>
                </div>

                {(mostrado || jaFeito) && (
                  <div className="surgir">
                    <p className="font-titulo text-4xl font-bold text-dourado-300 sm:text-5xl">🎉 {mostrado?.nome ?? atual.resultado!.nome}</p>
                    <p className="mt-1 text-sm text-white/75">
                      Concorreram {mostrado?.qtd_concorrentes ?? atual.resultado!.qtd_concorrentes} números pagos · registro {(mostrado?.hash_lista ?? atual.resultado!.hash_lista).slice(0, 12)}
                    </p>
                  </div>
                )}

                {erro && <p role="alert" className="rounded-xl bg-white p-3 font-bold text-magenta-700">{erro}</p>}

                {painel.pode_sortear && !atual.resultado && fase === "pronto" && (
                  <button type="button" onClick={() => setFase("confirmar")} className="min-h-16 rounded-3xl bg-dourado-500 px-10 font-titulo text-2xl font-bold text-roxo-950 shadow-lg active:scale-95">
                    Sortear {atual.colocacao}º prêmio
                  </button>
                )}
                {fase === "confirmar" && (
                  <button type="button" onClick={sortear} className="min-h-16 rounded-3xl bg-magenta-600 px-10 font-titulo text-2xl font-bold text-white shadow-lg ring-4 ring-white active:scale-95">
                    Confirmar: sortear agora!
                  </button>
                )}
                {fase === "girando" && <p className="font-titulo text-2xl font-bold">Sorteando…</p>}
                {(fase === "revelado" || jaFeito) && painel.premios.some((p) => !p.resultado && p.id !== atual.id) && (
                  <button type="button" onClick={proximoPremio} className="min-h-14 rounded-3xl bg-white px-8 font-bold text-roxo-800">
                    Próximo prêmio →
                  </button>
                )}
              </>
            ) : (
              <p className="py-16 font-titulo text-3xl font-bold">Todos os prêmios foram sorteados! 🎉</p>
            )}
          </section>

          {/* Lista de prêmios */}
          <aside className="flex flex-col gap-2">
            <p className="text-sm font-bold uppercase tracking-wide text-white/80">{painel.numeros_pagos.length} números pagos concorrendo</p>
            {painel.premios.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={fase === "girando"}
                onClick={() => { setEscolhido(p.id); setFase("pronto"); setVisor(null); setResultado(null); }}
                className={`flex min-h-14 items-center gap-3 rounded-2xl p-3 text-left ${p.id === atual?.id ? "bg-white text-roxo-900" : "bg-white/10 text-white"}`}
              >
                <span className="font-titulo text-xl font-bold">{p.colocacao}º</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{p.titulo}</span>
                  {p.resultado ? (
                    <span className="block text-sm font-bold">🏆 Nº {numeroFmt(p.resultado.numero, total)} · {p.resultado.nome}</span>
                  ) : (
                    <span className="block text-sm opacity-75">aguardando</span>
                  )}
                </span>
              </button>
            ))}
            <Link href={`/r/${painel.rifa.slug}`} target="_blank" className="mt-2 text-center text-sm font-bold underline">Ver página pública</Link>
          </aside>
        </div>
      </div>
    </div>
  );
}

function EncerrarBotao({ rifaId }: { rifaId: string }) {
  const router = useRouter();
  const [p, iniciar] = useTransition();
  return (
    <button
      type="button"
      disabled={p}
      aria-busy={p}
      onClick={() => {
        if (!window.confirm("Encerrar as vendas agora?")) return;
        iniciar(async () => {
          await mudarStatusAction(rifaId, "encerrada");
          router.refresh();
        });
      }}
      className="mt-3 min-h-12 rounded-xl bg-roxo-600 px-5 font-bold text-white disabled:opacity-70"
    >
      <TextoBotao pendente={p} texto="Encerrando…">Encerrar vendas agora</TextoBotao>
    </button>
  );
}
