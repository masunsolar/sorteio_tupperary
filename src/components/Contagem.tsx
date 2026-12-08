"use client";

import { useEffect, useState } from "react";

function partes(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/**
 * Contagem regressiva. Usa o relógio do SERVIDOR como referência
 * (o celular da pessoa pode estar com a hora errada).
 */
export function Contagem({
  alvo,
  agoraServidor,
  aoTerminar,
  compacta = false,
}: {
  alvo: string;
  agoraServidor: string;
  aoTerminar?: () => void;
  compacta?: boolean;
}) {
  const alvoMs = new Date(alvo).getTime();
  const [restante, setRestante] = useState(alvoMs - new Date(agoraServidor).getTime());

  useEffect(() => {
    const desvio = new Date(agoraServidor).getTime() - Date.now();
    let terminou = false;
    const tick = () => {
      const r = alvoMs - (Date.now() + desvio);
      setRestante(r);
      if (r <= 0 && !terminou) {
        terminou = true;
        aoTerminar?.();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [alvoMs, agoraServidor, aoTerminar]);

  const { d, h, m, s } = partes(restante);
  const dois = (n: number) => String(n).padStart(2, "0");

  if (compacta) {
    return (
      <span className="font-titulo tabular-nums" role="timer" aria-live="off">
        {restante <= 0 ? "00:00" : `${h + d * 24 > 0 ? `${h + d * 24}:` : ""}${dois(m)}:${dois(s)}`}
      </span>
    );
  }

  const blocos = [
    { v: d, l: d === 1 ? "dia" : "dias" },
    { v: h, l: "horas" },
    { v: m, l: "min" },
    { v: s, l: "seg" },
  ];
  return (
    <div className="flex justify-center gap-2" role="timer" aria-label={`Faltam ${d} dias, ${h} horas e ${m} minutos`}>
      {blocos.map((b) => (
        <div key={b.l} className="min-w-16 rounded-2xl bg-white/15 px-2 py-2 text-center backdrop-blur-sm">
          <div className="font-titulo text-3xl font-bold tabular-nums leading-none text-dourado-300">{dois(b.v)}</div>
          <div className="mt-1 text-xs font-semibold uppercase tracking-wide text-white/85">{b.l}</div>
        </div>
      ))}
    </div>
  );
}
