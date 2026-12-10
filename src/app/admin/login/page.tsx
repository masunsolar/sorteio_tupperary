"use client";

import { entrarAction } from "./acoes";
import { useAcaoForm } from "../(painel)/componentes";
import { TextoBotao } from "@/components/Carregando";

export default function Login() {
  const [estado, acao, enviando] = useAcaoForm(entrarAction);
  return (
    <main className="fundo-roxo flex min-h-dvh items-center justify-center px-4">
      <form onSubmit={acao} className="flex w-full max-w-sm flex-col gap-4 rounded-3xl bg-white p-6 shadow-xl">
        <h1 className="font-titulo text-2xl font-bold text-roxo-800">Área da organizadora</h1>
        <label className="flex flex-col gap-1 font-semibold text-roxo-900">
          E-mail
          <input name="email" type="email" required autoComplete="username" className="min-h-12 rounded-xl border-2 border-roxo-200 px-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1 font-semibold text-roxo-900">
          Senha
          <input name="senha" type="password" required autoComplete="current-password" className="min-h-12 rounded-xl border-2 border-roxo-200 px-3 font-normal" />
        </label>
        {estado?.erro && <p role="alert" className="rounded-xl bg-magenta-100 p-3 text-sm font-semibold text-magenta-700">{estado.erro}</p>}
        <button disabled={enviando} aria-busy={enviando} className="min-h-12 rounded-2xl bg-roxo-600 font-bold text-white disabled:opacity-60">
          <TextoBotao pendente={enviando} texto="Entrando…">Entrar</TextoBotao>
        </button>
      </form>
    </main>
  );
}
