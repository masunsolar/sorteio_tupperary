/** Peças de "carregando": girador para botões e blocos de esqueleto para páginas. */

export function Girador({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={`girar shrink-0 ${className}`}>
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21.5 12a9.5 9.5 0 0 0-9.5-9.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Conteúdo de botão que troca o texto e mostra o girador enquanto espera.
 * O texto "pendente" diz O QUE está acontecendo ("Reservando…"), não só "…".
 */
export function TextoBotao({ pendente, texto, children }: { pendente: boolean; texto: string; children: React.ReactNode }) {
  return pendente ? (
    <span className="inline-flex items-center justify-center gap-2">
      <Girador /> {texto}
    </span>
  ) : (
    <>{children}</>
  );
}

export function Bloco({ className = "", claro = false }: { className?: string; claro?: boolean }) {
  return <div aria-hidden className={`${claro ? "esqueleto-claro" : "esqueleto"} rounded-2xl ${className}`} />;
}

/** Aviso invisível para leitor de tela: "Carregando…" */
export function AvisoCarregando({ texto = "Carregando…" }: { texto?: string }) {
  return (
    <p role="status" className="sr-only">
      {texto}
    </p>
  );
}
