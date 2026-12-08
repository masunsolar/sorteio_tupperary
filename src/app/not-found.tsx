import Link from "next/link";
import { Cabecalho } from "@/components/Cabecalho";

export default function NaoEncontrado() {
  return (
    <>
      <Cabecalho compacto />
      <main className="mx-auto max-w-md px-4 py-12 text-center">
        <p className="text-5xl" aria-hidden>🔎</p>
        <h1 className="mt-2 font-titulo text-2xl font-bold text-roxo-800">Página não encontrada</h1>
        <p className="mt-2 text-roxo-900/75">O link pode estar incompleto ou a rifa já não existe.</p>
        <Link href="/" className="mt-6 inline-flex min-h-12 items-center rounded-2xl bg-roxo-600 px-6 font-bold text-white">Ver rifas</Link>
      </main>
    </>
  );
}
