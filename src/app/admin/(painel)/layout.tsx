import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/admin";
import { sairAction } from "../login/acoes";

export const metadata: Metadata = { title: "Administração", robots: { index: false, follow: false } };

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  await exigirAdmin();
  return (
    <>
      <header className="fundo-roxo text-white print:hidden">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-1 px-3 py-2 text-sm font-bold">
          <Link href="/admin" className="mr-auto rounded-lg px-2 py-2 font-titulo text-lg">Painel</Link>
          <Link href="/admin/config" className="rounded-lg px-3 py-2 hover:bg-white/15">Configurações</Link>
          <Link href="/" target="_blank" className="rounded-lg px-3 py-2 hover:bg-white/15">Ver site</Link>
          <form action={sairAction}>
            <button className="rounded-lg px-3 py-2 hover:bg-white/15">Sair</button>
          </form>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">{children}</main>
    </>
  );
}
