"use client";

import { useEffect, useRef, useState } from "react";
import { Girador } from "@/components/Carregando";

type Estado =
  | { tipo: "inicio" }
  | { tipo: "gerando"; anterior?: Gerada }
  | { tipo: "pronta"; img: Gerada }
  | { tipo: "erro"; msg: string };

interface Gerada {
  url: string; // object URL (blob:) para mostrar e baixar
  arquivo: File; // para o compartilhamento nativo do celular
}

/**
 * Gera a arte (PNG 1080×1920) com a situação atual da rifa, para postar no status
 * do WhatsApp/Instagram. A imagem é feita no servidor (rota ./imagem) só com dados
 * públicos; aqui só mostramos a prévia e oferecemos compartilhar/baixar.
 */
export function ImagemDivulgacao({ rifaId, slug, texto }: { rifaId: string; slug: string; texto: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "inicio" });
  const [podeCompartilhar, setPodeCompartilhar] = useState(false);
  const atual = useRef<string | null>(null);

  // Libera a memória da imagem quando sair da página
  useEffect(() => () => {
    if (atual.current) URL.revokeObjectURL(atual.current);
  }, []);

  async function gerar() {
    setEstado((e) => ({ tipo: "gerando", anterior: e.tipo === "pronta" ? e.img : undefined }));
    try {
      const r = await fetch(`/admin/rifas/${rifaId}/imagem`, { cache: "no-store" });
      if (!r.ok) {
        const msg = r.status === 409 ? await r.text() : "Não deu para gerar a imagem agora. Tente de novo.";
        setEstado({ tipo: "erro", msg });
        return;
      }
      const blob = await r.blob();
      const arquivo = new File([blob], `rifa-${slug}.png`, { type: "image/png" });
      const url = URL.createObjectURL(blob);
      if (atual.current) URL.revokeObjectURL(atual.current);
      atual.current = url;
      setPodeCompartilhar(typeof navigator.canShare === "function" && navigator.canShare({ files: [arquivo] }));
      setEstado({ tipo: "pronta", img: { url, arquivo } });
    } catch {
      setEstado({ tipo: "erro", msg: "Sem conexão. Confira a internet e tente de novo." });
    }
  }

  async function compartilhar(img: Gerada) {
    try {
      await navigator.share({ files: [img.arquivo], text: texto });
    } catch {
      /* ela fechou a janela de compartilhar: nada a fazer */
    }
  }

  const gerando = estado.tipo === "gerando";
  const img = estado.tipo === "pronta" ? estado.img : estado.tipo === "gerando" ? estado.anterior : undefined;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-roxo-700">
        Uma imagem no formato do status do WhatsApp e do Instagram, com os prêmios, a cartela e quem já pagou (só o primeiro
        nome e a inicial, nunca o telefone). Gere de novo sempre que quiser mostrar como está.
      </p>

      {estado.tipo === "inicio" ? (
        <button
          type="button"
          onClick={gerar}
          className="min-h-12 rounded-2xl bg-roxo-600 px-5 py-3 font-bold text-white shadow-md active:scale-[0.98]"
        >
          Gerar imagem para divulgar
        </button>
      ) : null}

      {gerando && !img ? (
        <div className="relative mx-auto aspect-[9/16] w-full max-w-xs">
          <div aria-hidden className="esqueleto absolute inset-0 rounded-2xl" />
          <p role="status" className="absolute inset-0 flex items-center justify-center gap-2 font-bold text-roxo-700">
            <Girador /> Gerando imagem…
          </p>
        </div>
      ) : null}

      {img ? (
        <>
          <div className="relative mx-auto w-full max-w-xs">
            {/* eslint-disable-next-line @next/next/no-img-element -- blob: local, o otimizador não se aplica */}
            <img
              src={img.url}
              width={1080}
              height={1920}
              alt="Prévia da imagem de divulgação da rifa"
              className={`h-auto w-full rounded-2xl shadow-md ring-1 ring-roxo-100 transition-opacity ${gerando ? "opacity-40" : ""}`}
            />
            {gerando ? (
              <p role="status" className="absolute inset-0 flex items-center justify-center gap-2 font-bold text-roxo-800">
                <Girador /> Atualizando…
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            {podeCompartilhar ? (
              <button
                type="button"
                disabled={gerando}
                onClick={() => compartilhar(img)}
                className="min-h-12 flex-1 rounded-2xl bg-[#1fa855] px-5 py-3 font-bold text-white shadow-md active:scale-[0.98] disabled:opacity-60"
              >
                Compartilhar imagem
              </button>
            ) : null}
            <a
              href={img.url}
              download={img.arquivo.name}
              aria-disabled={gerando}
              className={`flex min-h-12 flex-1 items-center justify-center rounded-2xl px-5 py-3 font-bold shadow-md active:scale-[0.98] ${
                podeCompartilhar ? "border-2 border-roxo-200 bg-white text-roxo-700" : "bg-roxo-600 text-white"
              }`}
            >
              Baixar imagem
            </a>
            <button
              type="button"
              onClick={gerar}
              disabled={gerando}
              className="min-h-12 rounded-2xl border-2 border-roxo-200 bg-white px-5 py-3 font-bold text-roxo-700 active:scale-[0.98] disabled:opacity-60"
            >
              Atualizar
            </button>
          </div>
        </>
      ) : null}

      {estado.tipo === "erro" ? (
        <div className="flex flex-col gap-2">
          <p role="alert" className="rounded-2xl bg-magenta-500/10 px-4 py-3 font-bold text-magenta-700">
            {estado.msg}
          </p>
          <button
            type="button"
            onClick={gerar}
            className="min-h-12 rounded-2xl border-2 border-roxo-200 bg-white px-5 py-3 font-bold text-roxo-700 active:scale-[0.98]"
          >
            Tentar de novo
          </button>
        </div>
      ) : null}
    </div>
  );
}
