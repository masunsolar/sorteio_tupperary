import { describe, it, expect } from "vitest";
import QRCode from "qrcode";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import {
  crc16, gerarPixCopiaECola, lerTlv, validarCrc, normalizarChavePix, normalizarTelefone,
  formatarTelefone, cpfValido, cnpjValido, textoPix,
} from "@/lib/pix";

describe("CRC16 do BR Code", () => {
  it("bate com o exemplo oficial do manual do Banco Central", () => {
    // Exemplo do Manual de Padrões para Iniciação do Pix (BCB)
    const exemplo =
      "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-426655440000" +
      "5204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D";
    expect(crc16(exemplo.slice(0, -4))).toBe("1D3D");
    expect(validarCrc(exemplo)).toBe(true);
  });

  it("detecta qualquer alteração", () => {
    const p = gerarPixCopiaECola({ chave: "+5518981242910", nome: "Aryadne Froio", cidade: "Sao Paulo", valorCentavos: 3000 });
    expect(validarCrc(p)).toBe(true);
    expect(validarCrc(p.replace("30.00", "10.00"))).toBe(false);
  });
});

describe("Pix copia e cola", () => {
  const base = {
    chave: "+5518981242910",
    nome: "Aryadne Froio",
    cidade: "Presidente Prudente",
    valorCentavos: 3000,
    txid: "RIFAK7P2QX9A",
  };

  it("monta todos os campos obrigatórios com os valores certos", () => {
    const p = gerarPixCopiaECola(base);
    const f = lerTlv(p);
    expect(f["00"]).toBe("01");
    expect(f["52"]).toBe("0000");
    expect(f["53"]).toBe("986");
    expect(f["54"]).toBe("30.00");
    expect(f["58"]).toBe("BR");
    expect(f["59"]).toBe("Aryadne Froio");
    expect(f["60"]).toBe("Presidente Prud"); // cortado em 15
    const conta = lerTlv(f["26"]);
    expect(conta["00"]).toBe("br.gov.bcb.pix");
    expect(conta["01"]).toBe("+5518981242910");
    expect(lerTlv(f["62"])["05"]).toBe("RIFAK7P2QX9A");
    expect(f["63"]).toMatch(/^[0-9A-F]{4}$/);
  });

  it("valores em centavos viram reais com 2 casas, sem erro de arredondamento", () => {
    for (const [c, s] of [[1, "0.01"], [10, "0.10"], [1000, "10.00"], [21470, "214.70"], [1999999, "19999.99"]] as const) {
      expect(lerTlv(gerarPixCopiaECola({ ...base, valorCentavos: c }))["54"]).toBe(s);
    }
  });

  it("remove acentos e caracteres que os bancos recusam", () => {
    const p = gerarPixCopiaECola({ ...base, nome: "Aryádne Fróio <script>", cidade: "São João" });
    const f = lerTlv(p);
    expect(f["59"]).toBe("Aryadne Froio script");
    expect(f["60"]).toBe("Sao Joao");
    expect(/^[\x20-\x7E]+$/.test(p)).toBe(true);
  });

  it("txid só alfanumérico, até 25", () => {
    const p = gerarPixCopiaECola({ ...base, txid: "ABC-123_xyz!" + "9".repeat(40) });
    expect(lerTlv(lerTlv(p)["62"])["05"]).toMatch(/^[A-Za-z0-9]{1,25}$/);
    expect(lerTlv(lerTlv(gerarPixCopiaECola({ ...base, txid: undefined }))["62"])["05"]).toBe("***");
  });

  it("recusa valor zero, negativo ou fracionado", () => {
    expect(() => gerarPixCopiaECola({ ...base, valorCentavos: 0 })).toThrow();
    expect(() => gerarPixCopiaECola({ ...base, valorCentavos: -5 })).toThrow();
    expect(() => gerarPixCopiaECola({ ...base, valorCentavos: 10.5 })).toThrow();
  });

  it("o QR Code gerado, lido de volta por um leitor, devolve exatamente o mesmo texto", async () => {
    const p = gerarPixCopiaECola(base);
    const buf = await QRCode.toBuffer(p, { errorCorrectionLevel: "M", margin: 2, scale: 6 });
    const png = PNG.sync.read(buf);
    const lido = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    expect(lido?.data).toBe(p);
  });

  it("funciona com os 5 tipos de chave", () => {
    const chaves = [
      normalizarChavePix("cpf", "529.982.247-25"),
      normalizarChavePix("cnpj", "11.222.333/0001-81"),
      normalizarChavePix("email", "Fulana@Exemplo.com"),
      normalizarChavePix("telefone", "(18) 98124-2910"),
      normalizarChavePix("aleatoria", "123E4567-E12B-12D1-A456-426655440000"),
    ];
    expect(chaves).toEqual([
      "52998224725", "11222333000181", "fulana@exemplo.com", "+5518981242910", "123e4567-e12b-12d1-a456-426655440000",
    ]);
    for (const chave of chaves) {
      const p = gerarPixCopiaECola({ ...base, chave });
      expect(validarCrc(p)).toBe(true);
      expect(lerTlv(lerTlv(p)["26"])["01"]).toBe(chave);
    }
  });
});

describe("Validação de chaves e telefones", () => {
  it("CPF/CNPJ com dígito verificador", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-80")).toBe(false);
  });

  it("telefone em vários formatos", () => {
    expect(normalizarTelefone("(18) 98124-2910")).toBe("5518981242910");
    expect(normalizarTelefone("18981242910")).toBe("5518981242910");
    expect(normalizarTelefone("+55 18 98124-2910")).toBe("5518981242910");
    expect(normalizarTelefone("1832221234")).toBe("551832221234"); // fixo
    expect(normalizarTelefone("(20) 98124-2910")).toBeNull(); // DDD inexistente
    expect(normalizarTelefone("18 88124-2910")).toBeNull(); // celular sem 9
    expect(normalizarTelefone("123")).toBeNull();
    expect(normalizarTelefone("")).toBeNull();
    expect(formatarTelefone("5518981242910")).toBe("(18) 98124-2910");
  });

  it("chaves inválidas dão erro amigável", () => {
    expect(() => normalizarChavePix("cpf", "123")).toThrow("CPF inválido");
    expect(() => normalizarChavePix("email", "sem-arroba")).toThrow("E-mail inválido");
    expect(() => normalizarChavePix("telefone", "999")).toThrow("Telefone inválido");
    expect(() => normalizarChavePix("aleatoria", "abc")).toThrow();
  });

  it("textoPix corta e limpa", () => {
    expect(textoPix("  Ção   Ãé  ", 25)).toBe("Cao Ae");
    expect(textoPix("A".repeat(40), 25)).toHaveLength(25);
  });
});
