import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { Cabecalho } from "@/components/Cabecalho";
import { BotaoCompartilhar, IconeWhatsApp } from "@/components/Compartilhar";
import { Confete } from "@/components/Confete";
import { Passos } from "@/components/Passos";
import { linkWhatsApp } from "@/lib/whatsapp";
import { buscarMinhaReserva } from "@/lib/dados";
import { env } from "@/lib/env";
import { dataExtenso, numeroFmt, reais } from "@/lib/formato";
import { gerarPixCopiaECola } from "@/lib/pix";
import type { MinhaReserva } from "@/lib/tipos";
import { AutoAtualizar, BotaoJaPaguei, CopiaECola, TempoRestante } from "./Interativo";

export const metadata: Metadata = { title: "Meus números", robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }> };

const STATUS: Record<MinhaReserva["status"], { titulo: string; texto: string; cor: string; icone: string }> = {
  pendente: { titulo: "Falta pagar", texto: "Seus números estão guardados. Pague o Pix abaixo antes do prazo.", cor: "bg-dourado-100 text-dourado-600 ring-dourado-300", icone: "⏳" },
  aguardando: { titulo: "Recebemos seu aviso!", texto: "Agora é só esperar a confirmação do pagamento. Seus números continuam guardados.", cor: "bg-roxo-100 text-roxo-700 ring-roxo-200", icone: "💜" },
  paga: { titulo: "Pagamento confirmado", texto: "Você está concorrendo! Boa sorte 🍀", cor: "bg-verde-100 text-verde-700 ring-verde-700/30", icone: "✅" },
  expirada: { titulo: "O prazo acabou", texto: "Como o pagamento não foi informado a tempo, os números foram liberados.", cor: "bg-slate-100 text-slate-700 ring-slate-300", icone: "⌛" },
  recusada: { titulo: "Pagamento não encontrado", texto: "A organizadora não localizou seu Pix e cancelou a reserva. Se você pagou, fale com ela.", cor: "bg-magenta-100 text-magenta-700 ring-magenta-500/30", icone: "⚠️" },
  liberada: { titulo: "Reserva cancelada", texto: "Esta reserva foi cancelada pela organizadora.", cor: "bg-slate-100 text-slate-700 ring-slate-300", icone: "✖️" },
};

export default async function MeusNumeros({ params }: Props) {
  const { token } = await params;
  const r = await buscarMinhaReserva(token);

  if (!r) {
    return (
      <>
        <Cabecalho compacto />
        <main className="mx-auto max-w-md px-4 py-10 text-center">
          <h1 className="font-titulo text-2xl font-bold text-roxo-800">Link não encontrado</h1>
          <p className="mt-2 text-roxo-900/75">Confira se copiou o link completo. Se perdeu, peça um novo para a organizadora.</p>
          <Link href="/" className="mt-6 inline-flex min-h-12 items-center rounded-2xl bg-roxo-600 px-6 font-bold text-white">Ver rifas</Link>
        </main>
      </>
    );
  }

  const st = STATUS[r.status];
  const total = r.rifa.total_numeros;
  const urlMeus = `${env.siteUrl}/meus/${token}`;
  const ganhou = r.premios_ganhos.length > 0;
  const sorteioTerminou = r.rifa.status === "sorteada";
  const sorteioComecou = r.rifa.qtd_sorteados > 0;
  // Em que passo a cliente está (some quando a reserva foi cancelada/expirou)
  const passos = r.status === "pendente" || r.status === "aguardando" ? 1 : r.status === "paga" ? (sorteioTerminou ? 3 : 2) : null;

  let pix: { codigo: string; qr: string } | null = null;
  if (r.pix && (r.status === "pendente" || r.status === "aguardando")) {
    // O VALOR vem do banco (calculado lá), nunca do navegador.
    const codigo = gerarPixCopiaECola({
      chave: r.pix.chave,
      nome: r.pix.nome,
      cidade: r.pix.cidade,
      valorCentavos: r.valor_centavos,
      txid: `RIFA${r.codigo}`,
    });
    const qr = await QRCode.toDataURL(codigo, { errorCorrectionLevel: "M", margin: 1, width: 520 });
    pix = { codigo, qr };
  }

  const contato = r.whatsapp_contato
    ? linkWhatsApp(`Olá! Sou ${r.nome}, reserva ${r.codigo} na rifa "${r.rifa.titulo}" (números ${r.numeros.join(", ")}).`, r.whatsapp_contato)
    : null;

  return (
    <>
      <Cabecalho compacto />
      {(r.status === "pendente" || r.status === "aguardando" || (r.status === "paga" && !sorteioTerminou)) && (
        <AutoAtualizar segundos={r.status === "paga" ? 30 : 15} />
      )}
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 py-5">
        <div>
          <p className="text-sm font-semibold text-roxo-900/70">Olá, {r.nome.split(" ")[0]}!</p>
          <h1 className="font-titulo text-2xl font-bold leading-tight text-roxo-800">{r.rifa.titulo}</h1>
          <p className="text-xs text-roxo-900/60">Reserva {r.codigo}</p>
        </div>

        {passos !== null && <Passos feitos={passos as 1 | 2 | 3} />}

        {/* Resultado do sorteio */}
        {ganhou && <Confete />}
        {ganhou && (
          <section className="surgir rounded-3xl bg-gradient-to-br from-dourado-300 to-dourado-500 p-5 text-center text-roxo-950 shadow-lg">
            <p className="text-5xl" aria-hidden>🎉</p>
            <h2 className="font-titulo text-3xl font-bold">Você ganhou!</h2>
            {r.premios_ganhos.map((g) => (
              <p key={g.colocacao} className="mt-1 font-bold">
                {g.colocacao}º prêmio · {g.premio} · Nº {numeroFmt(g.numero, total)}
              </p>
            ))}
            <p className="mt-2 text-sm font-semibold">A organizadora vai falar com você para combinar a entrega.</p>
          </section>
        )}
        {!ganhou && sorteioTerminou && r.status === "paga" && (
          <section className="rounded-3xl bg-white p-5 text-center shadow-sm ring-1 ring-roxo-100">
            <p className="text-4xl" aria-hidden>💜</p>
            <h2 className="font-titulo text-2xl font-bold text-roxo-800">Não foi dessa vez</h2>
            <p className="mt-1 text-roxo-900/75">Obrigada por participar! Fique de olho na próxima rifa.</p>
            <Link href={`/r/${r.rifa.slug}`} className="mt-3 inline-block font-bold text-roxo-700 underline">Ver ganhadores</Link>
          </section>
        )}
        {!ganhou && !sorteioTerminou && sorteioComecou && r.status === "paga" && (
          <p className="rounded-2xl bg-roxo-100 p-3 text-center font-semibold text-roxo-800">O sorteio está acontecendo agora! 🎥</p>
        )}

        {/* Status */}
        <section className={`entrar rounded-3xl p-4 ring-1 ${st.cor}`}>
          <p className="font-titulo text-xl font-bold">
            <span aria-hidden>{st.icone}</span> {st.titulo}
          </p>
          <p className="mt-1 text-sm font-semibold opacity-90">{st.texto}</p>
          {r.status === "pendente" && r.expira_em && (
            <p className="mt-2 font-bold">
              Tempo para pagar: <TempoRestante alvo={r.expira_em} agora={r.agora} />
            </p>
          )}
        </section>

        {/* Números */}
        <section className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
          <h2 className="font-bold text-roxo-900">
            {r.numeros.length === 1 ? "Seu número" : `Seus ${r.numeros.length} números`}
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {r.numeros.map((n) => {
              const premiado = r.premios_ganhos.some((g) => g.numero === n);
              return (
                <li
                  key={n}
                  className={`grid min-h-12 min-w-14 place-items-center rounded-2xl px-3 font-titulo text-xl font-bold ${
                    premiado ? "bg-dourado-500 text-roxo-950" : r.status === "paga" ? "bg-roxo-600 text-white" : "bg-roxo-50 text-roxo-800 ring-1 ring-roxo-200"
                  }`}
                >
                  {numeroFmt(n, total)}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 flex justify-between border-t border-roxo-100 pt-3 font-bold text-roxo-900">
            <span>Total</span> <span>{reais(r.valor_centavos)}</span>
          </p>
        </section>

        {/* Pix */}
        {pix && (
          <section className="flex flex-col gap-4 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-roxo-100">
            <div className="text-center">
              <h2 className="font-titulo text-2xl font-bold text-roxo-800">Pague com Pix</h2>
              <p className="font-titulo text-4xl font-bold text-magenta-600">{reais(r.valor_centavos)}</p>
              <p className="text-sm text-roxo-900/70">para {r.pix!.nome}</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pix.qr} alt="QR Code do Pix" width={260} height={260} className="mx-auto size-64 rounded-xl ring-1 ring-roxo-100" />
            <CopiaECola codigo={pix.codigo} />
            <ol className="list-decimal space-y-1 pl-5 text-sm text-roxo-900/80">
              <li>Copie o código (ou leia o QR Code com outro celular).</li>
              <li>No app do banco, escolha <strong>Pix copia e cola</strong> e cole.</li>
              <li>Confira o valor de <strong>{reais(r.valor_centavos)}</strong> e pague.</li>
              <li>Volte aqui e toque em <strong>Já paguei</strong>.</li>
            </ol>
            {r.status === "pendente" && <BotaoJaPaguei token={token} />}
          </section>
        )}

        {r.rifa.link_live && (r.status === "paga" || r.status === "aguardando") && (
          <a href={r.rifa.link_live} target="_blank" rel="noopener noreferrer nofollow" className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-roxo-700 px-4 font-bold text-white">
            <span className="size-2.5 rounded-full bg-red-500 pulsar" aria-hidden /> Live do sorteio · {dataExtenso(r.rifa.data_sorteio)}
          </a>
        )}

        {contato && (
          <a href={contato} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-[#1fa855] bg-white px-4 font-bold text-[#137a3c]">
            <IconeWhatsApp className="size-5" /> Falar com a organizadora
          </a>
        )}

        <section className="rounded-3xl bg-roxo-100/70 p-4">
          <h2 className="font-bold text-roxo-900">Guarde este link</h2>
          <p className="mb-3 text-sm text-roxo-900/75">É por ele que você acompanha seus números e o resultado. Não compartilhe com outras pessoas.</p>
          <BotaoCompartilhar texto={`Meus números da rifa "${r.rifa.titulo}":`} url={urlMeus} rotulo="Mandar para mim no WhatsApp" />
        </section>

        <Link href={`/r/${r.rifa.slug}`} className="text-center font-bold text-roxo-700 underline underline-offset-4">
          Voltar para a rifa
        </Link>
      </main>
    </>
  );
}
