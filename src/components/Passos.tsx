/**
 * Indicador dos 3 passos da compra.
 * Gradiente de meta: quem vê que está perto do fim tende a terminar.
 * Posição serial: o começo e o fim do caminho ficam sempre à vista.
 */
const PASSOS = ["Escolha", "Pague o Pix", "Concorra"];

export function Passos({ feitos, claro = false }: { feitos: 0 | 1 | 2 | 3; claro?: boolean }) {
  return (
    <ol className="flex items-center gap-1.5" aria-label={`Passo ${Math.min(feitos + 1, 3)} de 3`}>
      {PASSOS.map((p, i) => {
        const feito = i < feitos;
        const atual = i === feitos;
        return (
          <li key={p} className="flex flex-1 items-center gap-1.5" aria-current={atual ? "step" : undefined}>
            <span
              className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold transition-colors ${
                feito
                  ? "bg-verde-700 text-white"
                  : atual
                    ? "bg-magenta-600 text-white ring-4 ring-magenta-100"
                    : claro
                      ? "bg-white/20 text-white"
                      : "bg-roxo-100 text-roxo-700"
              }`}
            >
              {feito ? "✓" : i + 1}
            </span>
            <span className={`truncate text-xs font-bold ${atual ? (claro ? "text-white" : "text-magenta-700") : claro ? "text-white/80" : "text-roxo-900/70"}`}>
              {p}
            </span>
            {i < PASSOS.length - 1 && <span aria-hidden className={`h-0.5 min-w-2 flex-1 rounded ${feito ? "bg-verde-700" : claro ? "bg-white/25" : "bg-roxo-100"}`} />}
          </li>
        );
      })}
    </ol>
  );
}
