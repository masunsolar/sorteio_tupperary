import type { Metadata, Viewport } from "next";
import { Fredoka, Nunito } from "next/font/google";
import { headers } from "next/headers";
import Link from "next/link";
import { MARCA } from "@/lib/marca";
import "./globals.css";

const fredoka = Fredoka({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-fredoka" });
const nunito = Nunito({ subsets: ["latin"], weight: ["400", "600", "700", "800"], variable: "--font-nunito" });

export const metadata: Metadata = {
  title: { default: `${MARCA.nome} · ${MARCA.dona}`, template: `%s · ${MARCA.nome}` },
  description: `Escolha seu número da sorte e concorra a prêmios Tupperware com ${MARCA.dona}.`,
  openGraph: { title: MARCA.nome, description: `Rifas de produtos Tupperware com ${MARCA.dona}`, locale: "pt_BR", type: "website" },
};

export const viewport: Viewport = {
  themeColor: "#7b2cbf",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Ler os cabeçalhos torna todas as páginas dinâmicas: necessário para o
  // nonce do CSP ser aplicado aos scripts do Next em cada requisição.
  await headers();

  return (
    <html data-scroll-behavior="smooth" lang="pt-BR" className={`${fredoka.variable} ${nunito.variable}`}>
      <body className="min-h-dvh antialiased">
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
          Pular para o conteúdo
        </a>
        <div id="conteudo">{children}</div>
        <footer className="mx-auto max-w-3xl px-4 pb-10 pt-8 text-center text-sm text-roxo-900/70">
          <p>
            {MARCA.nome} · {MARCA.dona}
          </p>
          <p className="mt-1">
            <Link href="/privacidade" className="underline underline-offset-2">
              Privacidade
            </Link>
          </p>
        </footer>
      </body>
    </html>
  );
}
