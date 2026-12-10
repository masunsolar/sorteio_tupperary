"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { reservarAction } from "./acoes";
import { nomeCurto, numeroFmt, reais } from "@/lib/formato";
import { salvarReservaLocal } from "@/components/MinhasReservas";
import { Passos } from "@/components/Passos";
import { TextoBotao } from "@/components/Carregando";

type Estado = "livre" | "reservado" | "pago";

interface Props {
  slug: string;
  total: number;
  preco: number;
  reservados: number[];
  pagos: { n: number; nome: string }[];
  vendasAbertas: boolean;
}

const POR_PAGINA = 100;

/** Só usado no clique de "Escolher pra mim" (é só uma sugestão; o sorteio de verdade é no servidor). */
function sortearDaLista(lista: number[]) {
  return lista[Math.floor(Math.random() * lista.length)];
}

/** Formata o WhatsApp enquanto a pessoa digita: (18) 98124-2910 */
function mascaraTelefone(v: string) {
  const d = v.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function Cartela({ slug, total, preco, reservados, pagos, vendasAbertas }: Props) {
  const router = useRouter();
  const [selecionadosBrutos, setSelecionadosBrutos] = useState<number[]>([]);
  const setSelecionados = (f: (s: number[]) => number[]) => setSelecionadosBrutos((s) => f(s.filter((n) => !estados.has(n))));
  const [soLivres, setSoLivres] = useState(false);
  const [pagina, setPagina] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [aceite, setAceite] = useState(false);
  const [enviando, iniciar] = useTransition();
  const dialogo = useRef<HTMLDialogElement>(null);

  // (o React Compiler memoriza isso automaticamente)
  const estados = new Map<number, Estado>();
  for (const n of reservados) estados.set(n, "reservado");
  for (const p of pagos) estados.set(p.n, "pago");
  const donos = new Map(pagos.map((p) => [p.n, p.nome]));

  // Atualiza a cartela a cada 15 s (quem mais está reservando aparece).
  useEffect(() => {
    if (!vendasAbertas) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible" && !dialogo.current?.open) router.refresh();
    }, 15000);
    return () => clearInterval(id);
  }, [router, vendasAbertas]);

  // Se algum número escolhido foi pego por outra pessoa (cartela atualizou),
  // ele sai da seleção na hora — derivado na renderização, sem efeito.
  const perdidos = selecionadosBrutos.filter((n) => estados.has(n));
  const selecionados = perdidos.length ? selecionadosBrutos.filter((n) => !estados.has(n)) : selecionadosBrutos;
  const avisoPerdidos = perdidos.length
    ? `O número ${perdidos.map((n) => numeroFmt(n, total)).join(", ")} acabou de ser reservado por outra pessoa.`
    : null;

  const paginas = Math.ceil(total / POR_PAGINA);
  const inicio = pagina * POR_PAGINA + 1;
  const fim = Math.min(total, inicio + POR_PAGINA - 1);
  const numeros = [];
  for (let n = inicio; n <= fim; n++) if (!soLivres || !estados.has(n)) numeros.push(n);

  const livres = total - estados.size;
  const valor = selecionados.length * preco;

  function tocar(n: number) {
    setAviso(null);
    const e = estados.get(n);
    if (e === "pago") return setInfo(`Nº ${numeroFmt(n, total)} · ${donos.get(n)} ✓ pago`);
    if (e === "reservado") return setInfo(`Nº ${numeroFmt(n, total)} · reservado, aguardando pagamento`);
    if (!vendasAbertas) return;
    setInfo(null);
    navigator.vibrate?.(12);
    setSelecionados((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n].sort((a, b) => a - b)));
  }

  function aleatorio() {
    const disponiveis: number[] = [];
    for (let n = 1; n <= total; n++) if (!estados.has(n) && !selecionados.includes(n)) disponiveis.push(n);
    if (!disponiveis.length) return;
    const n = sortearDaLista(disponiveis);
    setSelecionados((s) => [...s, n].sort((a, b) => a - b));
    setPagina(Math.floor((n - 1) / POR_PAGINA));
    setInfo(`Sorteamos o nº ${numeroFmt(n, total)} para você 🍀`);
  }

  function abrir() {
    setErro(null);
    dialogo.current?.showModal();
  }

  function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro(null);
    iniciar(async () => {
      const r = await reservarAction({ slug, numeros: selecionados, nome, telefone, consentimento: aceite });
      if (r.ok) {
        salvarReservaLocal({ slug, token: r.token, codigo: r.codigo, numeros: selecionados, em: Date.now() });
        router.push(`/meus/${r.token}`);
        return;
      }
      setErro(r.erro);
      if (r.indisponiveis?.length) {
        setSelecionados((s) => s.filter((n) => !r.indisponiveis!.includes(n)));
        router.refresh();
      }
    });
  }

  const classe = (n: number) => {
    const e = estados.get(n);
    if (selecionados.includes(n)) return "saltar bg-magenta-600 text-white border-magenta-700 shadow-lg";
    if (e === "pago") return "bg-roxo-600 text-white border-roxo-700";
    if (e === "reservado") return "bg-dourado-100 text-dourado-600 border-dourado-300";
    return vendasAbertas
      ? "bg-white text-roxo-800 border-roxo-200 hover:border-roxo-500 active:scale-95"
      : "bg-white text-roxo-800/60 border-roxo-100";
  };

  return (
    <section id="cartela" aria-labelledby="titulo-cartela" className="scroll-mt-4 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100 sm:p-6">
      {vendasAbertas && (
        <div className="mb-4">
          <Passos feitos={0} />
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="titulo-cartela" className="font-titulo text-2xl font-bold text-roxo-800">
            {vendasAbertas ? "Escolha seu número da sorte" : "Cartela"}
          </h2>
          <p className="text-sm text-roxo-900/70">
            {livres} de {total} números livres · {reais(preco)} cada
          </p>
        </div>
        {vendasAbertas && livres > 0 && (
          <button type="button" onClick={aleatorio} className="min-h-11 rounded-xl bg-dourado-100 px-3 text-sm font-bold text-dourado-600 ring-1 ring-dourado-300">
            🍀 Escolher pra mim
          </button>
        )}
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-roxo-900/80" aria-label="Legenda">
        <li className="flex items-center gap-1.5"><span className="size-4 rounded border-2 border-roxo-200 bg-white" /> Livre</li>
        <li className="flex items-center gap-1.5"><span className="size-4 rounded border-2 border-dourado-300 bg-dourado-100" /> Reservado</li>
        <li className="flex items-center gap-1.5"><span className="size-4 rounded bg-roxo-600" /> Pago</li>
        {vendasAbertas && <li className="flex items-center gap-1.5"><span className="size-4 rounded bg-magenta-600" /> Sua escolha</li>}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-roxo-800">
          <input type="checkbox" checked={soLivres} onChange={(e) => setSoLivres(e.target.checked)} className="size-5 accent-roxo-600" />
          Mostrar só os livres
        </label>
        {paginas > 1 && (
          <select
            value={pagina}
            onChange={(e) => setPagina(Number(e.target.value))}
            className="ml-auto min-h-11 rounded-xl border-2 border-roxo-200 bg-white px-3 text-sm font-semibold text-roxo-800"
            aria-label="Faixa de números"
          >
            {Array.from({ length: paginas }, (_, i) => (
              <option key={i} value={i}>
                {numeroFmt(i * POR_PAGINA + 1, total)} a {numeroFmt(Math.min(total, (i + 1) * POR_PAGINA), total)}
              </option>
            ))}
          </select>
        )}
      </div>

      <p aria-live="polite" className="mt-2 min-h-6 text-sm font-semibold text-roxo-700">
        {avisoPerdidos ?? aviso ? <span className="text-magenta-700">{avisoPerdidos ?? aviso}</span> : info}
      </p>

      <div className="mt-1 grid grid-cols-5 gap-2 sm:grid-cols-10" role="group" aria-label="Números da cartela">
        {numeros.map((n) => {
          const e = estados.get(n);
          const sel = selecionados.includes(n);
          return (
            <button
              key={n}
              type="button"
              onClick={() => tocar(n)}
              aria-pressed={sel}
              aria-label={`Número ${n}${e === "pago" ? `, pago por ${donos.get(n)}` : e === "reservado" ? ", reservado" : sel ? ", selecionado" : ", livre"}`}
              className={`relative flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 font-titulo text-xl font-semibold tabular-nums transition ${classe(n)}`}
            >
              {numeroFmt(n, total)}
              {e === "pago" && !sel && <span className="max-w-full truncate px-1 font-sans text-[10px] font-bold leading-tight opacity-90">{donos.get(n)}</span>}
              {sel && <span aria-hidden className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-white text-xs text-magenta-600 shadow">✓</span>}
            </button>
          );
        })}
      </div>
      {numeros.length === 0 && <p className="py-6 text-center font-semibold text-roxo-900/70">Nenhum número livre nesta faixa.</p>}

      {!vendasAbertas && (
        <p className="mt-4 rounded-2xl bg-roxo-50 p-3 text-center font-semibold text-roxo-800">As vendas estão encerradas.</p>
      )}

      {/* Barra fixa embaixo com o total */}
      {vendasAbertas && selecionados.length > 0 && (
        <div className="entrar fixed inset-x-0 bottom-0 z-40 border-t border-roxo-100 bg-white/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 shadow-[0_-8px_24px_rgba(59,15,110,0.15)] backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-titulo text-lg font-bold leading-tight text-roxo-800">
                {selecionados.length} {selecionados.length === 1 ? "número" : "números"} · {reais(valor)}
              </p>
              <p className="truncate text-xs font-semibold text-roxo-900/70">
                {selecionados.map((n) => numeroFmt(n, total)).join(", ")}
              </p>
            </div>
            <button type="button" onClick={() => setSelecionadosBrutos([])} className="min-h-12 rounded-xl px-3 text-sm font-bold text-roxo-700">
              Limpar
            </button>
            <button type="button" onClick={abrir} className="min-h-12 rounded-2xl bg-magenta-600 px-5 font-bold text-white shadow-md">
              Reservar
            </button>
          </div>
        </div>
      )}
      {vendasAbertas && selecionados.length > 0 && <div className="h-24" aria-hidden />}

      <dialog
        ref={dialogo}
        aria-labelledby="titulo-reserva"
        className="m-0 mt-auto w-full max-w-none rounded-t-3xl bg-white p-0 backdrop:bg-roxo-950/60 sm:m-auto sm:max-w-md sm:rounded-3xl"
        onClick={(e) => {
          if (e.target === dialogo.current && !enviando) dialogo.current?.close();
        }}
      >
        <form onSubmit={enviar} className="flex flex-col gap-4 p-5 pb-[max(env(safe-area-inset-bottom),20px)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-magenta-600">Passo 2 de 3</p>
              <h3 id="titulo-reserva" className="font-titulo text-2xl font-bold text-roxo-800">Quase lá!</h3>
              <p className="text-sm text-roxo-900/75">
                {selecionados.length} {selecionados.length === 1 ? "número" : "números"}:{" "}
                <strong>{selecionados.map((n) => numeroFmt(n, total)).join(", ")}</strong>
              </p>
            </div>
            <button type="button" onClick={() => dialogo.current?.close()} className="grid size-11 place-items-center rounded-full bg-roxo-50 text-xl text-roxo-700" aria-label="Fechar">
              ×
            </button>
          </div>

          <label className="flex flex-col gap-1 font-semibold text-roxo-900">
            Seu nome
            <input
              required
              name="nome"
              autoComplete="name"
              minLength={2}
              maxLength={60}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className="min-h-12 rounded-xl border-2 border-roxo-200 px-3 text-lg font-normal outline-none focus:border-roxo-500"
              placeholder="Ex.: Maria Silva"
            />
          </label>
          <label className="flex flex-col gap-1 font-semibold text-roxo-900">
            Seu WhatsApp
            <input
              required
              name="telefone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={telefone}
              onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
              className="min-h-12 rounded-xl border-2 border-roxo-200 px-3 text-lg font-normal tabular-nums outline-none focus:border-roxo-500"
              placeholder="(18) 99999-9999"
            />
            <span className="text-xs font-normal text-roxo-900/65">Só a organizadora vê seu número. Na lista pública aparece apenas “{nomeCurto(nome) || "Maria S."}”.</span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 text-sm text-roxo-900/85">
            <input type="checkbox" required checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-roxo-600" />
            <span>
              Concordo em compartilhar meu nome e WhatsApp para esta rifa, conforme a{" "}
              <Link href="/privacidade" target="_blank" className="font-semibold underline">política de privacidade</Link>.
            </span>
          </label>

          {erro && <p role="alert" className="rounded-xl bg-magenta-100 p-3 text-sm font-semibold text-magenta-700">{erro}</p>}

          <button
            type="submit"
            disabled={enviando || selecionados.length === 0}
            aria-busy={enviando}
            className="min-h-14 rounded-2xl bg-magenta-600 text-lg font-bold text-white shadow-md disabled:opacity-60"
          >
            <TextoBotao pendente={enviando} texto="Guardando seus números…">{`Reservar e pagar ${reais(valor)} no Pix`}</TextoBotao>
          </button>
          <p className="text-center text-xs text-roxo-900/65">O Pix aparece na próxima tela. A reserva fica guardada por alguns minutos enquanto você paga.</p>
        </form>
      </dialog>
    </section>
  );
}
