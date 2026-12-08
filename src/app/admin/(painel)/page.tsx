import Link from "next/link";
import { exigirAdmin } from "@/lib/admin";
import { dataHora, reais } from "@/lib/formato";

const ROTULO: Record<string, string> = { rascunho: "Rascunho", aberta: "Aberta", encerrada: "Encerrada", sorteada: "Sorteada" };

interface Linha {
  id: string; slug: string; titulo: string; status: string; fim_vendas: string; total_numeros: number;
  pagos: number; aguardando: number; pendentes: number; arrecadado_centavos: number;
}

export default async function Painel() {
  const sb = await exigirAdmin();
  const [{ data: rifas }, { data: cfg }] = await Promise.all([sb.rpc("admin_rifas"), sb.rpc("admin_config")]);
  const lista = (rifas ?? []) as Linha[];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-titulo text-3xl font-bold text-roxo-800">Minhas rifas</h1>
        <Link href="/admin/rifas/nova" className="flex min-h-12 items-center rounded-2xl bg-magenta-600 px-5 font-bold text-white">+ Nova rifa</Link>
      </div>
      {!cfg?.pix_chave && (
        <Link href="/admin/config" className="rounded-2xl bg-dourado-100 p-4 font-bold text-dourado-600 ring-1 ring-dourado-300">
          ⚠️ Configure sua chave Pix antes de abrir uma rifa →
        </Link>
      )}
      {lista.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-roxo-900/70">Nenhuma rifa ainda.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {lista.map((r) => (
          <li key={r.id} className="flex flex-col gap-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
            <div className="flex items-start justify-between gap-2">
              <Link href={`/admin/rifas/${r.id}`} className="font-titulo text-xl font-bold text-roxo-800 underline-offset-4 hover:underline">{r.titulo}</Link>
              <span className="shrink-0 rounded-full bg-roxo-100 px-3 py-1 text-xs font-bold text-roxo-700">{ROTULO[r.status]}</span>
            </div>
            <p className="text-sm text-roxo-900/70">Vendas até {dataHora(r.fim_vendas)}</p>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-verde-100 p-2"><dt className="text-xs font-bold text-verde-700">Pagos</dt><dd className="font-titulo text-xl font-bold text-verde-700">{r.pagos}/{r.total_numeros}</dd></div>
              <div className={`rounded-xl p-2 ${r.aguardando ? "bg-magenta-100 text-magenta-700" : "bg-roxo-50 text-roxo-700"}`}><dt className="text-xs font-bold">Conferir Pix</dt><dd className="font-titulo text-xl font-bold">{r.aguardando}</dd></div>
              <div className="rounded-xl bg-roxo-50 p-2 text-roxo-700"><dt className="text-xs font-bold">Recebido</dt><dd className="font-bold">{reais(r.arrecadado_centavos)}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Link href={`/admin/rifas/${r.id}/reservas`} className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-roxo-600 px-3 text-sm font-bold text-white">Reservas</Link>
              <Link href={`/admin/rifas/${r.id}/sorteio`} className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-dourado-500 px-3 text-sm font-bold text-roxo-950">Sorteio</Link>
              <Link href={`/admin/rifas/${r.id}`} className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-white px-3 text-sm font-bold text-roxo-800 ring-2 ring-roxo-200">Editar</Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
