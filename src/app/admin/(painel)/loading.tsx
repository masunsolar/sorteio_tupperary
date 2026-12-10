import { AvisoCarregando, Bloco } from "@/components/Carregando";

/** O menu de cima continua usável; só o conteúdo mostra o esqueleto. */
export default function CarregandoPainel() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <AvisoCarregando />
      <Bloco className="h-8 w-56" />
      <Bloco className="h-4 w-72 max-w-full" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
          <Bloco className="h-6 w-1/2" />
          <Bloco className="mt-3 h-4 w-3/4" />
          <div className="mt-4 flex gap-2">
            <Bloco className="h-10 w-28" />
            <Bloco className="h-10 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}
