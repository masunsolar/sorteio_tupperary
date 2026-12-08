import Link from "next/link";
import { Cabecalho } from "@/components/Cabecalho";
import { listarRifas } from "@/lib/dados";
import { dataExtenso, reais } from "@/lib/formato";
import { urlFoto } from "@/lib/supabase/server";

export default async function Inicio() {
  const rifas = await listarRifas();
  const abertas = rifas.filter((r) => r.vendas_abertas);
  const outras = rifas.filter((r) => !r.vendas_abertas);

  return (
    <>
      <Cabecalho />
      <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6">
        {rifas.length === 0 && (
          <p className="rounded-3xl bg-white p-6 text-center font-semibold text-roxo-800 shadow-sm">
            Nenhuma rifa no momento. Volte em breve! 💜
          </p>
        )}

        {abertas.length > 0 && <h1 className="font-titulo text-2xl font-bold text-roxo-800">Rifas abertas</h1>}
        {abertas.map((r) => {
          const foto = urlFoto(r.foto_path);
          return (
            <Link key={r.slug} href={`/r/${r.slug}`} className="overflow-hidden rounded-3xl bg-white shadow-md ring-1 ring-roxo-100 transition active:scale-[0.99]">
              {foto && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={foto} alt="" className="aspect-[16/9] w-full object-cover" />
              )}
              <div className="p-4">
                <h2 className="font-titulo text-2xl font-bold text-roxo-800">{r.titulo}</h2>
                <p className="mt-1 text-sm font-semibold text-roxo-900/75">
                  {reais(r.preco_centavos)} cada · {r.total_numeros - r.ocupados} números livres
                </p>
                <p className="text-sm text-roxo-900/70">Sorteio: {dataExtenso(r.data_sorteio)}</p>
                <span className="mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-magenta-600 font-bold text-white">
                  Escolher meu número
                </span>
              </div>
            </Link>
          );
        })}

        {outras.length > 0 && <h2 className="mt-4 font-titulo text-xl font-bold text-roxo-800">Rifas anteriores</h2>}
        {outras.map((r) => (
          <Link key={r.slug} href={`/r/${r.slug}`} className="flex min-h-14 items-center justify-between rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-roxo-100">
            <span className="font-bold text-roxo-800">{r.titulo}</span>
            <span className="text-sm font-semibold text-roxo-900/60">{r.status === "sorteada" ? "Ver ganhadores" : "Aguardando sorteio"} →</span>
          </Link>
        ))}
      </main>
    </>
  );
}
