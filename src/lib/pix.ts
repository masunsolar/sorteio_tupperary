/**
 * Geração do "Pix copia e cola" (BR Code estático, padrão EMV-MPM do Banco Central).
 *
 * Formato: sequência de campos TLV -> ID (2 dígitos) + TAMANHO (2 dígitos) + VALOR.
 * O último campo (63) é um CRC16-CCITT calculado sobre todo o texto anterior
 * incluindo "6304". O app do banco recalcula e recusa se não bater.
 *
 * Referência: Manual de Padrões para Iniciação do Pix (BCB), anexo BR Code.
 */

export type TipoChavePix = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";

export interface DadosPix {
  chave: string;
  nome: string; // recebedor, até 25 caracteres
  cidade: string; // até 15 caracteres
  valorCentavos: number;
  txid?: string; // até 25 caracteres [A-Za-z0-9]
  descricao?: string;
}

/** Campo TLV. */
function tlv(id: string, valor: string): string {
  const tam = valor.length;
  if (tam > 99) throw new Error(`Campo ${id} excede 99 caracteres`);
  return id + String(tam).padStart(2, "0") + valor;
}

/** CRC16-CCITT-FALSE (polinômio 0x1021, valor inicial 0xFFFF), em hexa maiúsculo. */
export function crc16(texto: string): string {
  let crc = 0xffff;
  const bytes = new TextEncoder().encode(texto);
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Remove acentos e caracteres fora do ASCII imprimível (bancos rejeitam). */
export function textoPix(s: string, max: number): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 .,\-/]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

export function gerarPixCopiaECola(d: DadosPix): string {
  if (!Number.isInteger(d.valorCentavos) || d.valorCentavos <= 0) {
    throw new Error("Valor do Pix inválido");
  }
  const nome = textoPix(d.nome, 25);
  const cidade = textoPix(d.cidade, 15);
  if (!nome || !cidade) throw new Error("Nome e cidade do recebedor são obrigatórios");
  const txid = (d.txid ?? "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";

  let conta = tlv("00", "br.gov.bcb.pix") + tlv("01", d.chave);
  if (d.descricao) {
    const espaco = 99 - conta.length - 4;
    const desc = textoPix(d.descricao, Math.min(espaco, 40));
    if (desc) conta += tlv("02", desc);
  }

  const valor = (d.valorCentavos / 100).toFixed(2);

  const semCrc =
    tlv("00", "01") +
    tlv("26", conta) +
    tlv("52", "0000") +
    tlv("53", "986") +
    tlv("54", valor) +
    tlv("58", "BR") +
    tlv("59", nome) +
    tlv("60", cidade) +
    tlv("62", tlv("05", txid)) +
    "6304";

  return semCrc + crc16(semCrc);
}

/** Lê um BR Code em campos (usado nos testes e para conferência). */
export function lerTlv(texto: string): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < texto.length) {
    const id = texto.slice(i, i + 2);
    const tam = Number(texto.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(id) || Number.isNaN(tam)) throw new Error("TLV inválido");
    out[id] = texto.slice(i + 4, i + 4 + tam);
    if (out[id].length !== tam) throw new Error("TLV truncado");
    i += 4 + tam;
  }
  return out;
}

export function validarCrc(texto: string): boolean {
  if (texto.length < 8 || texto.slice(-8, -4) !== "6304") return false;
  return crc16(texto.slice(0, -4)) === texto.slice(-4);
}

// ---------------------------------------------------------------------
// Chaves Pix
// ---------------------------------------------------------------------
function digitos(s: string) {
  return s.replace(/\D/g, "");
}

export function cpfValido(cpf: string): boolean {
  const c = digitos(cpf);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (base: string, pesoIni: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoIni - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(c.slice(0, 9), 10) === Number(c[9]) && dv(c.slice(0, 10), 11) === Number(c[10]);
}

export function cnpjValido(cnpj: string): boolean {
  const c = digitos(cnpj);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const calc = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = base.split("").reduce((a, n, i) => a + Number(n) * pesos[i], 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(c.slice(0, 12)) === Number(c[12]) && calc(c.slice(0, 13)) === Number(c[13]);
}

/** DDDs válidos no Brasil (Anatel). */
const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48,
  49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

/**
 * Normaliza um telefone brasileiro para "55DDDNUMERO" (só dígitos).
 * Aceita "(18) 98124-2910", "18981242910", "+55 18 98124-2910"...
 * Devolve null se inválido.
 */
export function normalizarTelefone(entrada: string): string | null {
  let d = digitos(entrada ?? "");
  if (d.length === 12 || d.length === 13) {
    if (!d.startsWith("55")) return null;
    d = d.slice(2);
  }
  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  if (!DDDS.has(ddd)) return null;
  const num = d.slice(2);
  if (num.length === 9 && num[0] !== "9") return null;
  if (num.length === 8 && !/^[2-5]/.test(num)) return null; // fixo
  return "55" + d;
}

/** "5518981242910" -> "(18) 98124-2910" */
export function formatarTelefone(norm: string | null | undefined): string {
  if (!norm) return "";
  const d = norm.startsWith("55") ? norm.slice(2) : norm;
  const ddd = d.slice(0, 2), n = d.slice(2);
  return n.length === 9 ? `(${ddd}) ${n.slice(0, 5)}-${n.slice(5)}` : `(${ddd}) ${n.slice(0, 4)}-${n.slice(4)}`;
}

/**
 * Normaliza a chave Pix conforme o tipo, no formato que o BR Code exige.
 * Lança erro com mensagem amigável se inválida.
 */
export function normalizarChavePix(tipo: TipoChavePix, entrada: string): string {
  const s = (entrada ?? "").trim();
  switch (tipo) {
    case "cpf": {
      if (!cpfValido(s)) throw new Error("CPF inválido");
      return digitos(s);
    }
    case "cnpj": {
      if (!cnpjValido(s)) throw new Error("CNPJ inválido");
      return digitos(s);
    }
    case "telefone": {
      const t = normalizarTelefone(s);
      if (!t) throw new Error("Telefone inválido (use DDD + número)");
      return "+" + t;
    }
    case "email": {
      const e = s.toLowerCase();
      if (e.length > 77 || !/^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/.test(e)) throw new Error("E-mail inválido");
      return e;
    }
    case "aleatoria": {
      const u = s.toLowerCase();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(u)) {
        throw new Error("Chave aleatória inválida (formato 8-4-4-4-12)");
      }
      return u;
    }
  }
}
