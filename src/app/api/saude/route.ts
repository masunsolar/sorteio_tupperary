import { clienteServico } from "@/lib/supabase/server";

/**
 * Verificação de saúde. Chamar uma vez por dia (cron) também evita que o
 * Supabase gratuito pause o projeto por inatividade.
 */
export async function GET() {
  const { error } = await clienteServico().rpc("pub_ping");
  return Response.json({ ok: !error }, { status: error ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
