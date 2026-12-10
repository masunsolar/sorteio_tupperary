"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Girador } from "@/components/Carregando";

function Indicador() {
  const { pending } = useLinkStatus();
  // Sempre ocupa o espaço (sem "pulo" no layout); só aparece quando está carregando.
  return <Girador className={`size-3.5 transition-opacity ${pending ? "opacity-100" : "opacity-0"}`} />;
}

/** Link do menu: destaca a página atual (Lei de Jakob) e gira enquanto abre. */
export function NavLink({ href, exato = false, children, className = "" }: { href: string; exato?: boolean; children: React.ReactNode; className?: string }) {
  const caminho = usePathname();
  const ativo = exato ? caminho === href : caminho.startsWith(href);
  return (
    <Link
      href={href}
      aria-current={ativo ? "page" : undefined}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${ativo ? "bg-white/20" : "hover:bg-white/15"} ${className}`}
    >
      {children}
      <Indicador />
    </Link>
  );
}
