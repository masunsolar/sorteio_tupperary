"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { dataHora, numeroFmt, reais } from "@/lib/formato";
import { formatarTelefone } from "@/lib/pix";
import { linkWhatsApp } from "@/lib/whatsapp";
import { IconeWhatsApp } from "@/components/Compartilhar";
import { BotaoAcao, Mensagem, campo, rotulo, useAcaoForm } from "../../../componentes";
import { TextoBotao } from "@/components/Carregando";
import {
  cancelarReservaAction, confirmarPagamentoAction, liberarNumeroAction, novoLinkAction, vendaManualAction,
} from "../../../acoes";

export interface ReservaAdmin {
  id: string; codigo: string; nome: string; telefone: string | null; numeros: number[]; valor_centavos: number;
  status: "pendente" | "aguardando" | "paga" | "recusada" | "expirada" | "liberada"; origem: "site" | "manual";
  expira_em: string | null; criado_em: string; informou_pagamento_em: string | null; confirmado_em: string | null; ganhou: boolean;
}

const ABAS = [
  { id: "aguardando", nome: "Conferir Pix", filtro: (r: ReservaAdmin) => r.status === "aguardando" },
  { id: "pendente", nome: "Aguardando pagamento", filtro: (r: ReservaAdmin) => r.status === "pendente" },
  { id: "paga", nome: "Pagas", filtro: (r: ReservaAdmin) => r.status === "paga" },
  { id: "outras", nome: "Canceladas", filtro: (r: ReservaAdmin) => ["recusada", "expirada", "liberada"].includes(r.status) },
] as const;

const COR: Record<ReservaAdmin["status"], string> = {
  aguardando: "bg-magenta-100 text-magenta-700", pendente: "bg-dourado-100 text-dourado-600", paga: "bg-verde-100 text-verde-700",
  recusada: "bg-slate-100 text-slate-600", expirada: "bg-slate-100 text-slate-600", liberada: "bg-slate-100 text-slate-600",
};
const NOME: Record<ReservaAdmin["status"], string> = {
  aguardando: "Diz que pagou", pendente: "Não pagou ainda", paga: "Paga", recusada: "Recusada", expirada: "Expirou", liberada: "Liberada",
};

export function ListaReservas({ rifaId, titulo, total, reservas, podeVender }: {
  rifaId: string; titulo: string; total: number; reservas: ReservaAdmin[]; podeVender: boolean;
}) {
  const router = useRouter();
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>(reservas.some((r) => r.status === "aguardando") ? "aguardando" : "paga");
  const [busca, setBusca] = useState("");
  const [link, setLink] = useState<string | null>(null);

  // Atualiza sozinho a cada 20 s (novos "já paguei" aparecem)
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 20000);
    return () => clearInterval(t);
  }, [router]);

  const atual = ABAS.find((a) => a.id === aba)!;
  const termo = busca.trim().toLowerCase();
  const lista = reservas.filter(atual.filtro).filter((r) =>
    !termo || r.nome.toLowerCase().includes(termo) || r.codigo.toLowerCase().includes(termo) ||
    r.numeros.some((n) => String(n) === termo.replace(/^0+/, "")) || (r.telefone ?? "").includes(termo.replace(/\D/g, "") || "§"),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1 overflow-x-auto rounded-2xl bg-white p-1 ring-1 ring-roxo-100" role="tablist">
        {ABAS.map((a) => {
          const n = reservas.filter(a.filtro).length;
          return (
            <button key={a.id} role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
              className={`min-h-11 shrink-0 rounded-xl px-3 text-sm font-bold ${aba === a.id ? "bg-roxo-600 text-white" : "text-roxo-800"}`}>
              {a.nome} {n > 0 && <span className={`ml-1 rounded-full px-2 ${a.id === "aguardando" && aba !== a.id ? "bg-magenta-600 text-white" : "bg-white/25"}`}>{n}</span>}
            </button>
          );
        })}
      </div>
      <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, número, código ou telefone" className={campo} aria-label="Buscar" />

      {link && (
        <div className="flex flex-col gap-2 rounded-2xl bg-verde-100 p-3 text-sm">
          <p className="font-bold text-verde-700">Link “meus números” gerado. Envie para a pessoa:</p>
          <input readOnly value={link} className={`${campo} text-xs`} onFocus={(e) => e.currentTarget.select()} aria-label="Link gerado" />
          <button className="self-start text-sm font-bold underline" onClick={() => setLink(null)}>Fechar</button>
        </div>
      )}

      {lista.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-roxo-900/70">Nada aqui.</p>}

      <ul className="flex flex-col gap-3">
        {lista.map((r) => {
          const fone = r.telefone ? formatarTelefone(r.telefone) : null;
          const msg = r.status === "paga"
            ? `Oi, ${r.nome.split(" ")[0]}! Seu pagamento da rifa "${titulo}" foi confirmado ✅ Números: ${r.numeros.join(", ")}. Boa sorte! 🍀`
            : r.status === "aguardando"
              ? `Oi, ${r.nome.split(" ")[0]}! Sobre sua reserva ${r.codigo} na rifa "${titulo}"...`
              : `Oi, ${r.nome.split(" ")[0]}! Vi que você reservou os números ${r.numeros.join(", ")} na rifa "${titulo}". Conseguiu fazer o Pix?`;
          return (
            <li key={r.id} className="flex flex-col gap-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-bold text-roxo-900">{r.nome} {r.ganhou && "🏆"}</p>
                  <p className="text-sm text-roxo-900/70">
                    {r.codigo} · {r.origem === "manual" ? "venda manual" : `reservou ${dataHora(r.criado_em)}`}
                    {r.informou_pagamento_em && ` · disse que pagou ${dataHora(r.informou_pagamento_em)}`}
                  </p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${COR[r.status]}`}>{NOME[r.status]}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {r.numeros.map((n) => (
                  <span key={n} className="inline-flex items-center gap-1 rounded-xl bg-roxo-50 py-1 pl-3 pr-1 font-titulo text-lg font-bold text-roxo-800">
                    {numeroFmt(n, total)}
                    {["pendente", "aguardando", "paga"].includes(r.status) && r.numeros.length > 1 && (
                      <BotaoAcao pequeno cor="neutro" acao={liberarNumeroAction.bind(null, r.id, n)} confirmar={`Liberar só o número ${n} de ${r.nome}?`}>
                        <span aria-label={`Liberar número ${n}`}>×</span>
                      </BotaoAcao>
                    )}
                  </span>
                ))}
                <span className="ml-auto font-titulo text-xl font-bold text-roxo-800">{reais(r.valor_centavos)}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(r.status === "aguardando" || r.status === "pendente" || r.status === "expirada") && (
                  <BotaoAcao cor="verde" acao={confirmarPagamentoAction.bind(null, r.id)}
                    confirmar={`Confirmar que recebeu ${reais(r.valor_centavos)} de ${r.nome}? (confira no extrato, código ${r.codigo})`}>
                    ✓ Confirmar pagamento
                  </BotaoAcao>
                )}
                {(r.status === "aguardando" || r.status === "pendente") && (
                  <BotaoAcao cor="neutro" acao={cancelarReservaAction.bind(null, r.id, "recusada")}
                    confirmar={`Recusar: o Pix de ${r.nome} não foi encontrado? Os números ficam livres.`}>
                    Não recebi (recusar)
                  </BotaoAcao>
                )}
                {(r.status === "aguardando" || r.status === "pendente" || r.status === "paga") && (
                  <BotaoAcao cor="neutro" acao={cancelarReservaAction.bind(null, r.id, "liberada")}
                    confirmar={`Cancelar a reserva de ${r.nome} e liberar os números ${r.numeros.join(", ")}?`}>
                    Liberar números
                  </BotaoAcao>
                )}
                {fone && (
                  <a href={linkWhatsApp(msg, r.telefone)} target="_blank" rel="noopener noreferrer"
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1fa855] px-4 font-bold text-white">
                    <IconeWhatsApp className="size-5" /> {fone}
                  </a>
                )}
                <BotaoAcao cor="neutro" acao={novoLinkAction.bind(null, r.id)}
                  confirmar="Gerar um novo link 'meus números'? O link antigo deixa de funcionar."
                  aoConcluir={(res) => res.ok && setLink(res.dados as string)}>
                  Novo link
                </BotaoAcao>
              </div>
            </li>
          );
        })}
      </ul>

      {podeVender && <VendaManual rifaId={rifaId} aoCriar={setLink} />}
    </div>
  );
}

function VendaManual({ rifaId, aoCriar }: { rifaId: string; aoCriar: (l: string) => void }) {
  const router = useRouter();
  const [estado, acao, enviando] = useAcaoForm(vendaManualAction);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado?.ok && estado.dados) {
      aoCriar(estado.dados);
      form.current?.reset();
      router.refresh();
    }
  }, [estado, aoCriar, router]);
  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-roxo-100">
      <h2 className="font-titulo text-xl font-bold text-roxo-800">Lançar venda feita por fora</h2>
      <p className="mb-3 text-sm text-roxo-900/70">Para quem pagou em dinheiro ou combinou direto com você. Entra já como paga.</p>
      <form ref={form} onSubmit={acao} className="grid gap-3 sm:grid-cols-3">
        <input type="hidden" name="rifa_id" value={rifaId} />
        <label className={rotulo}>Números (ex.: 4, 18, 33)<input name="numeros" required className={campo} inputMode="numeric" /></label>
        <label className={rotulo}>Nome<input name="nome" required maxLength={60} className={campo} /></label>
        <label className={rotulo}>WhatsApp (opcional)<input name="telefone" type="tel" className={campo} /></label>
        <div className="flex flex-col gap-2 sm:col-span-3">
          <Mensagem r={estado?.ok ? { ok: true, msg: "Venda lançada!" } : estado} />
          <button disabled={enviando} aria-busy={enviando} className="min-h-12 rounded-2xl bg-roxo-600 font-bold text-white disabled:opacity-60">
            <TextoBotao pendente={enviando} texto="Lançando…">Lançar venda paga</TextoBotao>
          </button>
        </div>
      </form>
    </section>
  );
}
