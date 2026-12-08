import Link from "next/link";
import { MARCA } from "@/lib/marca";

export function Cabecalho({ compacto = false }: { compacto?: boolean }) {
  return (
    <header className="fundo-roxo text-white">
      <div className={`mx-auto max-w-3xl px-4 ${compacto ? "py-3" : "pb-6 pt-5"} text-center`}>
        <Link href="/" className="inline-block rounded-lg">
          <span className={`titulo-sorte block ${compacto ? "text-2xl" : "text-4xl sm:text-5xl"} font-bold`}>
            {MARCA.nome}
          </span>
          <span className={`block font-semibold text-white/90 ${compacto ? "text-xs" : "mt-1 text-sm"}`}>
            com {MARCA.dona} · produtos Tupperware
          </span>
        </Link>
      </div>
    </header>
  );
}
