import { Cabecalho } from "@/components/Cabecalho";
import { AvisoCarregando, Bloco } from "@/components/Carregando";

export default function CarregandoInicio() {
  return (
    <>
      <Cabecalho />
      <AvisoCarregando />
      <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6" aria-busy="true">
        <Bloco className="h-8 w-48" />
        {[0, 1].map((i) => (
          <div key={i} className="rounded-3xl bg-white p-4 shadow-md ring-1 ring-roxo-100">
            <Bloco className="h-7 w-2/3" />
            <Bloco className="mt-3 h-4 w-1/2" />
            <Bloco className="mt-2 h-4 w-3/5" />
            <Bloco className="mt-4 h-12" />
          </div>
        ))}
      </main>
    </>
  );
}
