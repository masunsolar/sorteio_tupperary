"use client";

export default function Erro({ reset }: { error: Error; reset: () => void }) {
  // Não mostramos detalhes técnicos ao público.
  return (
    <main className="mx-auto max-w-md px-4 py-12 text-center">
      <p className="text-5xl" aria-hidden>😕</p>
      <h1 className="mt-2 font-titulo text-2xl font-bold text-roxo-800">Algo deu errado</h1>
      <p className="mt-2 text-roxo-900/75">Tente de novo em alguns segundos.</p>
      <button onClick={reset} className="mt-6 min-h-12 rounded-2xl bg-roxo-600 px-6 font-bold text-white">Tentar de novo</button>
    </main>
  );
}
