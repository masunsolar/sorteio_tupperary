"use client";

import { useState } from "react";

const CORES = ["#f5a623", "#ffd27a", "#c2187a", "#d9348f", "#ffffff", "#8e2de2", "#1fa855"];

function gerarPecas() {
  return Array.from({ length: 90 }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 1.2,
    dur: 2.6 + Math.random() * 2.2,
    cor: CORES[i % CORES.length],
    rot: Math.random() * 360,
  }));
}

/** Chuva de confete (só visual; respeita "reduzir movimento"). */
export function Confete() {
  const [pecas] = useState(gerarPecas);
  return (
    <div aria-hidden>
      {pecas.map((p, i) => (
        <span key={i} className="confete" style={{ left: `${p.left}vw`, background: p.cor, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, transform: `rotate(${p.rot}deg)` }} />
      ))}
    </div>
  );
}
