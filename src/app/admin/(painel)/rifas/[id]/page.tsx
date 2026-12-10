import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/admin";
import { env } from "@/lib/env";
import { reais } from "@/lib/formato";
import { urlFoto } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validacao";
import { BotaoCompartilhar } from "@/components/Compartilhar";
import { BotaoAcao, ExcluirRifa, FormPremio, FormRifa, type PremioAdmin, type RifaAdmin } from "../../componentes";
import { ImagemDivulgacao } from "../../ImagemDivulgacao";
import { anonimizarAction, mudarStatusAction, removerPremioAction } from "../../acoes";

export default async function EditarRifa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const sb = await exigirAdmin();
  const { data } = await sb.rpc("admin_rifa", { p_id: id });
  if (!data) notFound();
  const rifa = data as RifaAdmin & { premios: PremioAdmin[]; qtd_reservas?: number };
  const travado = rifa.sorteio_iniciado || rifa.status === "sorteada";
  const url = `${env.siteUrl}/r/${rifa.slug}`;
  const proxima = (rifa.premios.at(-1)?.colocacao ?? 0) + 1;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-titulo text-3xl font-bold text-roxo-800">{rifa.titulo}</h1>
        <Link href={`/admin/rifas/${rifa.id}/reservas`} className="flex min-h-11 items-center rounded-xl bg-roxo-600 px-4 font-bold text-white">Reservas</Link>
        <Link href={`/admin/rifas/${rifa.id}/sorteio`} className="flex min-h-11 items-center rounded-xl bg-dourado-500 px-4 font-bold text-roxo-950">Sorteio</Link>
      </div>

      <section className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-roxo-100">
        <h2 className="font-titulo text-xl font-bold text-roxo-800">Situação: {{ rascunho: "Rascunho (ninguém vê)", aberta: "Aberta para vendas", encerrada: "Vendas encerradas", sorteada: "Sorteada" }[rifa.status]}</h2>
        <div className="flex flex-wrap gap-2">
          {rifa.status === "rascunho" && (
            <BotaoAcao cor="magenta" acao={mudarStatusAction.bind(null, rifa.id, "aberta")} confirmar="Publicar a rifa? Ela ficará visível e aberta para reservas.">
              Publicar e abrir vendas
            </BotaoAcao>
          )}
          {rifa.status === "aberta" && (
            <BotaoAcao cor="neutro" acao={mudarStatusAction.bind(null, rifa.id, "encerrada")} confirmar="Encerrar as vendas agora? Ninguém mais poderá reservar.">
              Encerrar vendas agora
            </BotaoAcao>
          )}
          {rifa.status === "encerrada" && !rifa.sorteio_iniciado && (
            <BotaoAcao cor="neutro" acao={mudarStatusAction.bind(null, rifa.id, "aberta")}>Reabrir vendas</BotaoAcao>
          )}
          {rifa.status === "aberta" && !rifa.tem_reservas && (
            <BotaoAcao cor="neutro" acao={mudarStatusAction.bind(null, rifa.id, "rascunho")}>Voltar para rascunho</BotaoAcao>
          )}
          {rifa.status === "sorteada" && (
            <BotaoAcao cor="neutro" acao={anonimizarAction.bind(null, rifa.id)}
              confirmar="Apagar os telefones e reduzir os nomes desta rifa (ex.: 'Maria S.')? Faça isso depois de entregar os prêmios. Não dá para desfazer.">
              Apagar dados pessoais (LGPD)
            </BotaoAcao>
          )}
        </div>
        {rifa.status !== "rascunho" && <BotaoCompartilhar texto={`🍀 ${rifa.titulo} · ${reais(rifa.preco_centavos)} o número!`} url={url} />}
      </section>

      <section className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-roxo-100">
        <h2 className="font-titulo text-xl font-bold text-roxo-800">Imagem para divulgar</h2>
        {rifa.status === "rascunho" ? (
          <p className="text-sm text-roxo-700">Publique a rifa para gerar a imagem de divulgação com a cartela.</p>
        ) : (
          <ImagemDivulgacao rifaId={rifa.id} slug={rifa.slug} texto={`🍀 ${rifa.titulo} · escolha seu número: ${url}`} />
        )}
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-roxo-100">
        <h2 className="mb-3 font-titulo text-xl font-bold text-roxo-800">Dados da rifa</h2>
        <FormRifa rifa={rifa} />
      </section>

      <section className="flex flex-col gap-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-roxo-100">
        <h2 className="font-titulo text-xl font-bold text-roxo-800">Prêmios</h2>
        {travado && <p className="text-sm font-semibold text-roxo-900/70">O sorteio já começou: os prêmios não podem mais mudar.</p>}
        {rifa.premios.map((p) => (
          <div key={p.id} className="rounded-2xl bg-roxo-50 p-3">
            <FormPremio rifaId={rifa.id} premio={p} fotoUrl={urlFoto(p.foto_path)} bloqueado={travado} />
            {!travado && (
              <div className="mt-2 text-right">
                <BotaoAcao pequeno cor="neutro" acao={removerPremioAction.bind(null, p.id, rifa.id)} confirmar={`Remover o ${p.colocacao}º prêmio?`}>
                  Remover prêmio
                </BotaoAcao>
              </div>
            )}
          </div>
        ))}
        {!travado && (
          <div className="rounded-2xl border-2 border-dashed border-roxo-200 p-3">
            <h3 className="mb-2 font-bold text-roxo-800">Novo prêmio</h3>
            <FormPremio key={`novo-${proxima}`} rifaId={rifa.id} proximaColocacao={proxima} />
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm ring-2 ring-magenta-500/30">
        <h2 className="font-titulo text-xl font-bold text-magenta-700">Excluir rifa</h2>
        <ExcluirRifa rifa={rifa} qtdReservas={rifa.qtd_reservas ?? 0} />
      </section>
    </div>
  );
}
