import { Cabecalho } from "@/components/Cabecalho";
import { AvisoCarregando, Bloco } from "@/components/Carregando";

export default function CarregandoMeus() {
  return (
    <>
      <Cabecalho compacto />
      <AvisoCarregando texto="Carregando seus números…" />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 py-5" aria-busy="true">
        <div>
          <Bloco className="h-4 w-24" />
          <Bloco className="mt-2 h-8 w-3/4" />
        </div>
        <Bloco className="h-24 rounded-3xl" />
        <section className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
          <Bloco className="h-5 w-32" />
          <div className="mt-3 flex gap-2">
            {[0, 1, 2].map((i) => <Bloco key={i} className="h-12 w-14" />)}
          </div>
        </section>
        <section className="flex flex-col items-center gap-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
          <Bloco className="h-7 w-40" />
          <Bloco className="h-10 w-32" />
          <Bloco className="size-64 rounded-xl" />
          <Bloco className="h-12 w-full" />
        </section>
      </main>
    </>
  );
}
