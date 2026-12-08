import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/admin";
import { urlFoto } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validacao";
import { PalcoSorteio, type Painel } from "./PalcoSorteio";

export default async function Sorteio({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const sb = await exigirAdmin();
  const { data } = await sb.rpc("admin_painel_sorteio", { p_rifa: id });
  if (!data) notFound();
  const painel = data as Painel;
  painel.premios = painel.premios.map((p) => ({ ...p, foto_url: urlFoto(p.foto_path) }));
  return <PalcoSorteio painel={painel} />;
}
