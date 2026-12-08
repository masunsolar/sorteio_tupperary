import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/admin";
import { uuidSchema } from "@/lib/validacao";
import { ListaReservas, type ReservaAdmin } from "./ListaReservas";

export default async function Reservas({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const sb = await exigirAdmin();
  const [{ data: rifa }, { data: reservas }] = await Promise.all([
    sb.rpc("admin_rifa", { p_id: id }),
    sb.rpc("admin_reservas", { p_rifa: id }),
  ]);
  if (!rifa) notFound();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href={`/admin/rifas/${id}`} className="text-sm font-bold text-roxo-700 underline">← {rifa.titulo}</Link>
        <h1 className="font-titulo text-3xl font-bold text-roxo-800">Reservas</h1>
      </div>
      <ListaReservas
        rifaId={id}
        titulo={rifa.titulo}
        total={rifa.total_numeros}
        reservas={(reservas ?? []) as ReservaAdmin[]}
        podeVender={(rifa.status === "aberta" || rifa.status === "encerrada") && !rifa.sorteio_iniciado}
      />
    </div>
  );
}
