import type { Metadata } from "next";
import { Cabecalho } from "@/components/Cabecalho";
import { MARCA } from "@/lib/marca";

export const metadata: Metadata = { title: "Privacidade" };

export default function Privacidade() {
  return (
    <>
      <Cabecalho compacto />
      <main className="mx-auto max-w-2xl px-4 py-6">
        <article className="space-y-4 rounded-3xl bg-white p-5 leading-relaxed text-roxo-950 shadow-sm ring-1 ring-roxo-100">
          <h1 className="font-titulo text-2xl font-bold text-roxo-800">Política de privacidade</h1>
          <p>
            Este site é usado por <strong>{MARCA.dona}</strong> para organizar rifas de produtos. Levamos seus dados a sério e
            pedimos apenas o necessário, de acordo com a Lei Geral de Proteção de Dados (LGPD).
          </p>
          <h2 className="font-bold text-roxo-800">Quais dados coletamos</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Nome</strong>: para identificar quem escolheu cada número.</li>
            <li><strong>WhatsApp</strong>: para a organizadora confirmar pagamentos e avisar quem ganhou.</li>
            <li>Um código anônimo derivado do seu endereço de internet, por pouco tempo, só para impedir abusos (não guardamos o endereço em si).</li>
          </ul>
          <h2 className="font-bold text-roxo-800">O que fica público</h2>
          <p>Apenas o primeiro nome e a inicial do sobrenome (ex.: “Maria S.”) e os números escolhidos. Seu WhatsApp <strong>nunca</strong> aparece para outras pessoas.</p>
          <h2 className="font-bold text-roxo-800">Por quanto tempo</h2>
          <p>Depois do sorteio, a organizadora apaga os telefones e reduz os nomes ao formato “Maria S.”, mantendo apenas o histórico dos resultados.</p>
          <h2 className="font-bold text-roxo-800">Seus direitos</h2>
          <p>Você pode pedir a qualquer momento para ver, corrigir ou apagar seus dados falando com a organizadora pelo WhatsApp.</p>
          <h2 className="font-bold text-roxo-800">Pagamentos</h2>
          <p>O pagamento é feito por Pix diretamente para a organizadora. Este site não recebe nem guarda dados bancários.</p>
        </article>
      </main>
    </>
  );
}
