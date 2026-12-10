/**
 * Arte de divulgação da rifa (1080×1920, formato de status do WhatsApp/Instagram).
 * Segue a estrutura da arte que a organizadora já usava (prêmios em cima, cartela
 * com os nomes, valores embaixo), mas é gerada a partir dos dados do site.
 *
 * Só usa dados PÚBLICOS (primeiro nome + inicial). Nunca telefone, nunca chave Pix:
 * o pagamento é pelo link, com o valor exato e os números já reservados.
 *
 * Satori (o motor que desenha) só entende flexbox: todo <div> com mais de um
 * filho precisa de display:flex, e textos com variáveis vão como template string.
 */
import { dataExtenso, numeroFmt, reais } from "@/lib/formato";
import type { RifaPublica } from "@/lib/tipos";

export const LARGURA = 1080;
export const ALTURA = 1920;

const COR = {
  roxo950: "#2a0b4d",
  roxo800: "#4c148f",
  roxo700: "#5b1a9e",
  roxo600: "#7b2cbf",
  roxo500: "#8e2de2",
  roxo100: "#efe3fc",
  magenta700: "#a0125f",
  magenta600: "#c2187a",
  dourado300: "#ffd27a",
  dourado500: "#f5a623",
  dourado600: "#c97a00",
  dourado100: "#fff3d6",
};

// Nomes em cores variadas, como na arte feita à mão (cada pessoa sempre com a mesma cor)
const CORES_NOMES = ["#c2187a", "#7b2cbf", "#0f7a4f", "#c97a00", "#1f6fd1", "#d9348f", "#5b1a9e", "#0e8a8a"];
function corDoNome(nome: string) {
  let h = 0;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CORES_NOMES[h % CORES_NOMES.length];
}

export interface DadosArte {
  rifa: RifaPublica;
  dona: string;
  marca: string;
  url: string;          // link da rifa (sem https://, para caber)
  fotos: (string | null)[]; // data URLs PNG, na ordem dos prêmios
  agora: Date;
}

/**
 * Corta o texto para caber em `largura` px. Não usamos overflow:hidden nas casinhas:
 * cada uma vira uma máscara no SVG e a imagem demorava ~3 s para rasterizar (agora ~0,2 s).
 * Conta ~0,6 da fonte por letra (média da Nunito 800), o que sobra dá folga.
 */
function caber(texto: string, largura: number, fonte: number) {
  const max = Math.max(3, Math.floor(largura / (fonte * 0.6)));
  return texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto;
}

function horaCurta(d: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(d).replace(",", " às");
}

function Premios({ rifa, fotos }: Pick<DadosArte, "rifa" | "fotos">) {
  const lista = rifa.premios.slice(0, 5);
  const extra = rifa.premios.length - lista.length;
  const lado = lista.length <= 3 ? 230 : 172;
  const ganhou = new Map(rifa.resultados.map((r) => [r.colocacao, r]));
  return (
    <div style={{ display: "flex", justifyContent: "center", gap: 14, width: "100%" }}>
      {lista.map((p, i) => {
        const g = ganhou.get(p.colocacao);
        return (
          <div key={p.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: lado + 16 }}>
            <div style={{ display: "flex", position: "relative", width: lado, height: lado, borderRadius: 28, overflow: "hidden", background: "rgba(255,255,255,0.16)", border: "4px solid rgba(255,255,255,0.35)" }}>
              {fotos[i] ? (
                // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
                <img src={fotos[i]!} width={lado} height={lado} style={{ objectFit: "cover" }} />
              ) : (
                <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", fontFamily: "Fredoka", fontSize: lado * 0.42, color: "rgba(255,255,255,0.55)" }}>
                  {`${p.colocacao}º`}
                </div>
              )}
              {fotos[i] ? (
                <div style={{ display: "flex", position: "absolute", top: 8, left: 8, background: i === 0 ? COR.dourado500 : "white", color: COR.roxo950, borderRadius: 999, padding: "2px 14px", fontFamily: "Fredoka", fontSize: 34 }}>
                  {`${p.colocacao}º`}
                </div>
              ) : null}
            </div>
            <div style={{ display: "flex", marginTop: 8, fontFamily: "Nunito", fontWeight: 800, fontSize: 24, color: "white", textAlign: "center", lineHeight: 1.1, maxWidth: lado + 16, maxHeight: 54, overflow: "hidden", justifyContent: "center" }}>
              {p.titulo}
            </div>
            {p.valor_centavos ? (
              <div style={{ display: "flex", marginTop: 4, background: COR.dourado300, color: COR.roxo950, borderRadius: 999, padding: "2px 12px", fontFamily: "Nunito", fontWeight: 800, fontSize: 24 }}>
                {reais(p.valor_centavos)}
              </div>
            ) : null}
            {g ? (
              <div style={{ display: "flex", marginTop: 4, color: COR.dourado300, fontFamily: "Nunito", fontWeight: 800, fontSize: 22 }}>
                {`Nº ${numeroFmt(g.numero, rifa.total_numeros)} · ${g.nome}`}
              </div>
            ) : null}
          </div>
        );
      })}
      {extra > 0 ? (
        <div style={{ display: "flex", alignItems: "center", fontFamily: "Fredoka", fontSize: 40, color: "white" }}>{`+${extra}`}</div>
      ) : null}
    </div>
  );
}

function Cartela({ rifa, altura }: { rifa: RifaPublica; altura: number }) {
  const total = rifa.total_numeros;
  const largura = LARGURA - 96;
  const pagos = new Map(rifa.pagos.map((p) => [p.n, p.nome]));
  const reservados = new Set(rifa.reservados);
  const premiados = new Map(rifa.resultados.map((r) => [r.numero, r.colocacao]));

  // Cartelas muito grandes não cabem legíveis: mostra só os números livres.
  if (total > 200) {
    const livres: number[] = [];
    for (let n = 1; n <= total; n++) if (!pagos.has(n) && !reservados.has(n)) livres.push(n);
    const mostrar = livres.slice(0, 330);
    return (
      <div style={{ display: "flex", flexDirection: "column", width: largura, height: altura, background: "white", borderRadius: 32, padding: 28 }}>
        <div style={{ display: "flex", fontFamily: "Fredoka", fontSize: 44, color: COR.roxo800 }}>{`${livres.length} números livres`}</div>
        <div style={{ display: "flex", marginTop: 12, fontFamily: "Nunito", fontWeight: 700, fontSize: 30, color: COR.roxo700, lineHeight: 1.35 }}>
          {mostrar.map((n) => numeroFmt(n, total)).join("  ") + (livres.length > mostrar.length ? `  … e mais ${livres.length - mostrar.length}` : "")}
        </div>
      </div>
    );
  }

  const cols = total <= 75 ? 5 : 10;
  const linhas = Math.ceil(total / cols);
  const gap = 6;
  const celW = Math.floor((largura - 24 - gap * (cols - 1)) / cols);
  const celH = Math.floor((altura - 24 - gap * (linhas - 1)) / linhas);
  const comNomes = cols === 5 && celH >= 52;
  const fonteNum = Math.max(18, Math.min(comNomes ? 30 : 34, Math.floor(celH * (comNomes ? 0.42 : 0.55))));
  const fonteNome = Math.max(16, Math.min(28, Math.floor(celH * 0.36)));

  const celulas = [];
  for (let n = 1; n <= total; n++) {
    const nome = pagos.get(n);
    const premio = premiados.get(n);
    const reservado = !nome && reservados.has(n);
    const fundo = premio ? COR.dourado300 : nome ? "#ffffff" : reservado ? COR.dourado100 : "#f6f1fd";
    const borda = premio ? COR.dourado500 : nome ? "#d9c6f3" : reservado ? "#ffd27a" : "#e6dbf7";
    celulas.push(
      <div
        key={n}
        style={{
          display: "flex", flexDirection: comNomes ? "column" : "row", justifyContent: comNomes ? "flex-start" : "center", alignItems: comNomes ? "flex-start" : "center",
          width: celW, height: celH, background: fundo, border: `2px solid ${borda}`, borderRadius: 14, padding: comNomes ? "4px 10px" : 0,
        }}
      >
        <div style={{ display: "flex", fontFamily: "Fredoka", fontSize: fonteNum, color: nome || premio ? COR.roxo800 : "#8f7aa8", lineHeight: 1.05 }}>
          {numeroFmt(n, total)}
        </div>
        {comNomes && (nome || reservado || premio) ? (
          <div style={{ display: "flex", fontFamily: "Nunito", fontWeight: 800, fontSize: reservado ? fonteNome * 0.8 : fonteNome, lineHeight: 1.05, color: premio ? COR.roxo950 : reservado ? COR.dourado600 : corDoNome(nome!), whiteSpace: "nowrap" }}>
            {caber(premio ? `${premio}º ${nome ?? ""}` : nome ?? "reservado", celW - 24, reservado ? fonteNome * 0.8 : fonteNome)}
          </div>
        ) : null}
      </div>,
    );
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap, width: largura, height: altura, background: "white", borderRadius: 32, padding: 12, alignContent: "flex-start" }}>
      {celulas}
    </div>
  );
}

export function ArteDivulgacao({ rifa, dona, marca, url, fotos, agora }: DadosArte) {
  const livres = rifa.total_numeros - rifa.pagos.length - rifa.reservados.length;
  const sorteada = rifa.status === "sorteada";
  const temPremios = rifa.premios.length > 0;
  // Altura que sobra para a cartela depois do topo, prêmios e rodapé
  const alturaCartela = 1920 - 48 - 150 - (temPremios ? 320 : 0) - 120 - 250 - 48;

  return (
    <div
      style={{
        display: "flex", flexDirection: "column", alignItems: "center", width: LARGURA, height: ALTURA, padding: "48px 48px",
        backgroundImage: `linear-gradient(160deg, ${COR.roxo500} 0%, ${COR.roxo700} 55%, ${COR.magenta700} 120%)`, fontFamily: "Nunito", color: "white",
      }}
    >
      {/* Topo */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", height: 150 }}>
        <div style={{ display: "flex", fontFamily: "Fredoka", fontSize: 92, color: COR.dourado300, lineHeight: 1, textShadow: `0 5px 0 ${COR.dourado600}` }}>{marca}</div>
        <div style={{ display: "flex", marginTop: 14, fontWeight: 700, fontSize: 34, color: "rgba(255,255,255,0.92)" }}>{`com ${dona} · produtos Tupperware`}</div>
      </div>

      {/* Prêmios */}
      {temPremios ? (
        <div style={{ display: "flex", height: 320, width: "100%" }}>
          <Premios rifa={rifa} fotos={fotos} />
        </div>
      ) : null}

      {/* Chamada */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", height: 120 }}>
        <div style={{ display: "flex", fontFamily: "Fredoka", fontSize: 54, lineHeight: 1.1 }}>
          {sorteada ? "Sorteio realizado!" : rifa.vendas_abertas ? "Escolha seu número da sorte" : "Vendas encerradas"}
        </div>
        <div style={{ display: "flex", fontWeight: 800, fontSize: 40, color: COR.dourado300 }}>
          {sorteada ? `Obrigada a todas que participaram!` : `${reais(rifa.preco_centavos)} cada número · ${livres} ${livres === 1 ? "livre" : "livres"}`}
        </div>
      </div>

      <Cartela rifa={rifa} altura={alturaCartela} />

      {/* Rodapé */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", height: 250, marginTop: 20, borderRadius: 32, background: "rgba(42,11,77,0.45)", padding: "22px 28px" }}>
        <div style={{ display: "flex", fontWeight: 800, fontSize: 32 }}>{`Sorteio ao vivo: ${dataExtenso(rifa.data_sorteio)}`}</div>
        {!sorteada ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 14 }}>
            <div style={{ display: "flex", fontWeight: 700, fontSize: 28, color: "rgba(255,255,255,0.85)" }}>Escolha e pague o Pix pelo link:</div>
            <div style={{ display: "flex", marginTop: 6, background: COR.dourado300, color: COR.roxo950, borderRadius: 22, padding: "6px 26px", fontFamily: "Fredoka", fontSize: url.length > 34 ? 34 : 42 }}>{url}</div>
          </div>
        ) : (
          <div style={{ display: "flex", marginTop: 14, fontWeight: 700, fontSize: 30, color: "rgba(255,255,255,0.9)" }}>{`Veja os ganhadores em ${url}`}</div>
        )}
        <div style={{ display: "flex", marginTop: "auto", fontWeight: 700, fontSize: 22, color: "rgba(255,255,255,0.7)" }}>
          {`Atualizado em ${horaCurta(agora)} · só concorrem números com pagamento confirmado`}
        </div>
      </div>
    </div>
  );
}
