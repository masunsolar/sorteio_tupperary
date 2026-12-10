"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { informarPagamentoAction } from "./acoes";
import { Contagem } from "@/components/Contagem";
import { TextoBotao } from "@/components/Carregando";

/** Recarrega os dados de tempos em tempos enquanto algo pode mudar. */
export function AutoAtualizar({ segundos }: { segundos: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, segundos * 1000);
    return () => clearInterval(id);
  }, [router, segundos]);
  return null;
}

export function CopiaECola({ codigo }: { codigo: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="pix-cc" className="text-sm font-bold text-roxo-900">Pix copia e cola</label>
      <textarea
        id="pix-cc"
        readOnly
        value={codigo}
        rows={3}
        onFocus={(e) => e.currentTarget.select()}
        className="w-full resize-none rounded-xl border-2 border-roxo-200 bg-roxo-50 p-2 font-mono text-xs break-all text-roxo-900"
      />
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(codigo);
          } catch {
            (document.getElementById("pix-cc") as HTMLTextAreaElement | null)?.select();
            document.execCommand?.("copy");
          }
          setCopiado(true);
          setTimeout(() => setCopiado(false), 3000);
        }}
        className={`min-h-14 rounded-2xl text-lg font-bold text-white shadow-md active:scale-[0.98] ${copiado ? "bg-verde-700" : "bg-roxo-600"}`}
      >
        {copiado ? "Copiado! Agora cole no app do banco ✓" : "Copiar código Pix"}
      </button>
    </div>
  );
}

export function BotaoJaPaguei({ token }: { token: string }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const [confirmar, setConfirmar] = useState(false);

  if (!confirmar) {
    return (
      <button type="button" onClick={() => setConfirmar(true)} className="min-h-14 w-full rounded-2xl bg-magenta-600 text-lg font-bold text-white shadow-md active:scale-[0.98]">
        Já paguei ✓
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-magenta-100 p-3">
      <p className="font-semibold text-magenta-700">Você já fez o Pix com o valor exato?</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => setConfirmar(false)} className="min-h-12 flex-1 rounded-xl bg-white font-bold text-roxo-700">
          Ainda não
        </button>
        <button
          type="button"
          disabled={enviando}
          aria-busy={enviando}
          onClick={() =>
            iniciar(async () => {
              const r = await informarPagamentoAction(token);
              if (!r.ok) setErro(r.erro ?? "Erro");
              router.refresh();
              // A confirmação aparece no topo: leva a cliente até ela (senão parece que nada aconteceu)
              if (r.ok) window.scrollTo({ top: 0, behavior: "smooth" });
            })
          }
          className="min-h-12 flex-1 rounded-xl bg-magenta-600 font-bold text-white disabled:opacity-60"
        >
          <TextoBotao pendente={enviando} texto="Avisando…">Sim, paguei</TextoBotao>
        </button>
      </div>
      {erro && <p role="alert" className="text-sm font-semibold text-magenta-700">{erro}</p>}
    </div>
  );
}

export function TempoRestante({ alvo, agora }: { alvo: string; agora: string }) {
  const router = useRouter();
  const recarregar = useCallback(() => setTimeout(() => router.refresh(), 1500), [router]);
  return <Contagem alvo={alvo} agoraServidor={agora} aoTerminar={recarregar} compacta />;
}
