import { Cabecalho } from "@/components/Cabecalho";
import { AvisoCarregando, Bloco } from "@/components/Carregando";

/** Aparece NA HORA do toque, enquanto o servidor busca a rifa. Mesmo formato da página real. */
export default function CarregandoRifa() {
  return (
    <>
      <Cabecalho compacto />
      <AvisoCarregando texto="Carregando a rifa…" />
      <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 pb-6" aria-busy="true">
        <section className="fundo-roxo -mx-4 flex flex-col items-center rounded-b-[2rem] px-4 pb-6 pt-2">
          <Bloco claro className="h-9 w-3/4 max-w-sm" />
          <Bloco claro className="mt-5 h-4 w-40" />
          <div className="mt-3 flex gap-2">
            {[0, 1, 2, 3].map((i) => <Bloco key={i} claro className="h-16 w-16" />)}
          </div>
          <div className="mt-5 grid w-full max-w-md grid-cols-2 gap-2">
            <Bloco claro className="h-[4.5rem]" />
            <Bloco claro className="h-[4.5rem]" />
          </div>
          <Bloco claro className="mt-4 h-2.5 w-full max-w-md" />
          <Bloco claro className="mt-5 h-14 w-full max-w-md" />
        </section>

        <div>
          <Bloco className="h-7 w-28" />
          <div className="-mx-4 mt-2 flex gap-3 overflow-hidden px-4">
            <Bloco className="aspect-[4/3] w-[82%] shrink-0 rounded-3xl sm:w-[46%]" />
            <Bloco className="aspect-[4/3] w-[82%] shrink-0 rounded-3xl sm:w-[46%]" />
          </div>
        </div>

        <section className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
          <Bloco className="h-7 w-64 max-w-full" />
          <Bloco className="mt-2 h-4 w-44" />
          <div className="mt-5 grid grid-cols-5 gap-2 sm:grid-cols-10">
            {Array.from({ length: 20 }, (_, i) => (
              <div key={i} aria-hidden className="min-h-14 rounded-2xl border-2 border-dashed border-roxo-200" />
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
