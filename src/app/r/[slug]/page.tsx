import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Cabecalho } from "@/components/Cabecalho";
import { Contagem } from "@/components/Contagem";
import { BotaoCompartilhar } from "@/components/Compartilhar";
import { MinhasReservas } from "@/components/MinhasReservas";
import { buscarRifa } from "@/lib/dados";
import { env } from "@/lib/env";
import { dataExtenso, numeroFmt, reais } from "@/lib/formato";
import { urlFoto } from "@/lib/supabase/server";
import type { Premio, RifaPublica } from "@/lib/tipos";
import { Cartela } from "./Cartela";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const rifa = await buscarRifa(slug);
  if (!rifa) return { title: "Rifa não encontrada" };
  const foto = urlFoto(rifa.premios[0]?.foto_path);
  const descricao = `${rifa.premios.length} prêmios · ${reais(rifa.preco_centavos)} cada número · sorteio ${dataExtenso(rifa.data_sorteio)}`;
  return {
    title: rifa.titulo,
    description: descricao,
    openGraph: { title: rifa.titulo, description: descricao, images: foto ? [{ url: foto }] : undefined, url: `${env.siteUrl}/r/${rifa.slug}` },
  };
}

function Medalha({ colocacao }: { colocacao: number }) {
  const cores = ["bg-dourado-500 text-roxo-950", "bg-slate-200 text-slate-800", "bg-orange-300 text-orange-950"];
  return (
    <span className={`inline-grid min-w-12 place-items-center rounded-full px-2 py-1 font-titulo text-lg font-bold shadow ${cores[colocacao - 1] ?? "bg-white text-roxo-800"}`}>
      {colocacao}º
    </span>
  );
}

function CartaoPremio({ p, ganhador }: { p: Premio; ganhador?: RifaPublica["resultados"][number] }) {
  const foto = urlFoto(p.foto_path);
  return (
    <article className="w-[82%] shrink-0 overflow-hidden rounded-3xl bg-white shadow-md ring-1 ring-roxo-100 sm:w-[46%]">
      <div className="relative aspect-[4/3] bg-roxo-100">
        {foto ? (
          // Imagens já são reduzidas e convertidas para WebP no upload.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={foto} alt={p.titulo} className="size-full object-cover" loading="lazy" decoding="async" />
        ) : (
          <div className="grid size-full place-items-center text-5xl" aria-hidden>🎁</div>
        )}
        <div className="absolute left-3 top-3"><Medalha colocacao={p.colocacao} /></div>
      </div>
      <div className="p-4">
        <h3 className="font-titulo text-xl font-bold leading-tight text-roxo-800">{p.titulo}</h3>
        {p.descricao && <p className="mt-1 text-sm text-roxo-900/75">{p.descricao}</p>}
        {p.valor_centavos ? (
          <p className="mt-2 inline-block rounded-full bg-dourado-100 px-3 py-1 text-sm font-bold text-dourado-600">
            Vale {reais(p.valor_centavos)}
          </p>
        ) : null}
        {ganhador && (
          <p className="mt-3 rounded-2xl bg-verde-100 p-3 font-bold text-verde-700">
            🏆 Nº {ganhador.numero} · {ganhador.nome}
          </p>
        )}
      </div>
    </article>
  );
}

export default async function PaginaRifa({ params }: Props) {
  const { slug } = await params;
  const rifa = await buscarRifa(slug);
  if (!rifa) notFound();

  const ocupados = rifa.reservados.length + rifa.pagos.length;
  const pct = Math.round((ocupados / rifa.total_numeros) * 100);
  const url = `${env.siteUrl}/r/${rifa.slug}`;
  const ganhadores = new Map(rifa.resultados.map((r) => [r.colocacao, r]));
  const sorteioFeito = rifa.resultados.length > 0;
  const textoShare = `🍀 ${rifa.titulo}\n${rifa.premios.length} prêmios Tupperware! Escolha seu número por ${reais(rifa.preco_centavos)}:`;

  return (
    <>
      <Cabecalho compacto />
      <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 pb-6">
        {/* Topo roxo com título e contagem */}
        <section className="fundo-roxo -mx-4 rounded-b-[2rem] px-4 pb-6 pt-2 text-center text-white">
          <h1 className="font-titulo text-3xl font-bold leading-tight sm:text-4xl">{rifa.titulo}</h1>
          {rifa.descricao && <p className="mx-auto mt-2 max-w-xl whitespace-pre-line text-white/90">{rifa.descricao}</p>}

          <div className="mt-4">
            {rifa.vendas_abertas ? (
              <>
                <p className="mb-2 text-sm font-bold uppercase tracking-wider text-white/85">As vendas encerram em</p>
                <Contagem alvo={rifa.fim_vendas} agoraServidor={rifa.agora} />
              </>
            ) : rifa.status === "sorteada" ? (
              <p className="inline-block rounded-full bg-white/20 px-4 py-2 font-bold">Sorteio realizado 🎉</p>
            ) : (
              <p className="inline-block rounded-full bg-white/20 px-4 py-2 font-bold">Vendas encerradas · aguardando o sorteio</p>
            )}
          </div>

          <dl className="mx-auto mt-5 grid max-w-md grid-cols-2 gap-2 text-left">
            <div className="rounded-2xl bg-white/15 p-3">
              <dt className="text-xs font-bold uppercase text-white/80">Cada número</dt>
              <dd className="font-titulo text-2xl font-bold text-dourado-300">{reais(rifa.preco_centavos)}</dd>
            </div>
            <div className="rounded-2xl bg-white/15 p-3">
              <dt className="text-xs font-bold uppercase text-white/80">Sorteio ao vivo</dt>
              <dd className="text-sm font-bold leading-snug">{dataExtenso(rifa.data_sorteio)}</dd>
            </div>
          </dl>

          <div className="mx-auto mt-4 max-w-md text-left">
            <div className="flex justify-between text-xs font-bold text-white/90">
              <span>{ocupados} de {rifa.total_numeros} números já escolhidos</span>
              <span>{pct}%</span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Números já escolhidos" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-dourado-300" style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className="mx-auto mt-5 flex max-w-md flex-col gap-2">
            {rifa.vendas_abertas && (
              <a href="#cartela" className="flex min-h-14 items-center justify-center rounded-2xl bg-dourado-300 font-titulo text-xl font-bold text-roxo-950 shadow-lg">
                Escolher meu número ↓
              </a>
            )}
            {rifa.link_live && (
              <a href={rifa.link_live} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-5 font-bold text-roxo-700 shadow">
                <span className="size-2.5 rounded-full bg-red-500 pulsar" aria-hidden /> Assistir à live do sorteio
              </a>
            )}
          </div>
        </section>

        {sorteioFeito && (
          <section className="rounded-3xl bg-white p-4 shadow-sm ring-2 ring-dourado-300">
            <h2 className="font-titulo text-2xl font-bold text-roxo-800">🏆 Ganhadores</h2>
            <ol className="mt-2 flex flex-col gap-2">
              {rifa.resultados.map((r) => (
                <li key={r.colocacao} className="flex items-center gap-3 rounded-2xl bg-roxo-50 p-3">
                  <Medalha colocacao={r.colocacao} />
                  <div className="min-w-0">
                    <p className="font-bold text-roxo-900">
                      Nº {numeroFmt(r.numero, rifa.total_numeros)} · {r.nome}
                    </p>
                    <p className="truncate text-sm text-roxo-900/70">{r.premio}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section aria-labelledby="titulo-premios">
          <h2 id="titulo-premios" className="font-titulo text-2xl font-bold text-roxo-800">Prêmios</h2>
          <div className="carrossel -mx-4 mt-2 flex gap-3 overflow-x-auto px-4 pb-2">
            {rifa.premios.map((p) => (
              <CartaoPremio key={p.id} p={p} ganhador={ganhadores.get(p.colocacao)} />
            ))}
          </div>
          {rifa.premios.length > 1 && <p className="text-center text-xs font-semibold text-roxo-900/60">Arraste para o lado para ver todos →</p>}
        </section>

        <MinhasReservas slug={rifa.slug} />

        <Cartela
          slug={rifa.slug}
          total={rifa.total_numeros}
          preco={rifa.preco_centavos}
          reservados={rifa.reservados}
          pagos={rifa.pagos}
          vendasAbertas={rifa.vendas_abertas}
        />

        <section className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
          <h2 className="font-titulo text-xl font-bold text-roxo-800">Chame as amigas! 💜</h2>
          <p className="mb-3 text-sm text-roxo-900/75">Mande o link no WhatsApp.</p>
          <BotaoCompartilhar texto={textoShare} url={url} />
        </section>

        <details className="group rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-titulo text-xl font-bold text-roxo-800">
            Quem está concorrendo ({rifa.participantes.length})
            <span className="transition group-open:rotate-180" aria-hidden>▾</span>
          </summary>
          {rifa.participantes.length === 0 ? (
            <p className="mt-2 text-roxo-900/70">Ainda ninguém com pagamento confirmado. Seja a primeira!</p>
          ) : (
            <ul className="mt-2 grid grid-cols-2 gap-2">
              {rifa.participantes.map((p, i) => (
                <li key={`${p.nome}-${i}`} className="rounded-xl bg-roxo-50 px-3 py-2 text-sm font-semibold text-roxo-900">
                  {p.nome} <span className="text-roxo-900/60">· {p.qtd} {p.qtd === 1 ? "nº" : "nºs"}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-roxo-900/60">Mostramos só o primeiro nome e a inicial. Entram no sorteio apenas números com pagamento confirmado.</p>
        </details>

        <details className="group rounded-3xl bg-roxo-100/60 p-4 text-sm text-roxo-900/85">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-titulo text-lg font-bold text-roxo-800">
            Regras do sorteio
            <span className="transition group-open:rotate-180" aria-hidden>▾</span>
          </summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>Só concorrem números com pagamento confirmado pela organizadora (eles ficam roxos na cartela).</li>
            <li>Se você não tocar em “Já paguei” no prazo, o número volta a ficar livre.</li>
            <li>O sorteio é feito ao vivo, um prêmio por vez. Número premiado não concorre de novo.</li>
            <li>O número é sorteado pelo sistema e fica registrado — ninguém consegue sortear de novo.</li>
          </ul>
        </details>
      </main>
    </>
  );
}
