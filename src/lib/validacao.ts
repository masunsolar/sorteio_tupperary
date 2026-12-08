import { z } from "zod";
import { normalizarTelefone } from "@/lib/pix";

/**
 * Esquemas de validação. O servidor SEMPRE valida de novo (o navegador pode
 * ser manipulado), e o banco valida uma terceira vez.
 */

export const nomeSchema = z
  .string()
  .transform((s) => s.replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(2, "Informe seu nome")
      .max(60, "Nome muito longo")
      .regex(/^[\p{L}\p{M}' .-]+$/u, "Use apenas letras no nome"),
  );

export const telefoneSchema = z
  .string()
  .max(30)
  .transform((s, ctx) => {
    const t = normalizarTelefone(s);
    if (!t) {
      ctx.addIssue({ code: "custom", message: "WhatsApp inválido. Use DDD + número." });
      return z.NEVER;
    }
    return t;
  });

export const slugSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/);

export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const uuidSchema = z.string().uuid();

export const reservaSchema = z.object({
  slug: slugSchema,
  numeros: z.array(z.number().int().min(1).max(10000)).min(1, "Escolha pelo menos um número").max(500),
  nome: nomeSchema,
  telefone: telefoneSchema,
  consentimento: z.literal(true, { message: "É preciso aceitar para continuar" }),
});

const linkLive = z
  .string()
  .trim()
  .max(300)
  .refine((s) => s === "" || /^https:\/\/[^\s<>"'`]+$/.test(s), "O link precisa começar com https://")
  .refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      return u.protocol === "https:" && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "Link inválido");

export const rifaSchema = z
  .object({
    id: uuidSchema.optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/, "Use só letras minúsculas, números e hífen (3 a 50)"),
    titulo: z.string().trim().min(3, "Título muito curto").max(80),
    descricao: z.string().trim().max(1000).optional().default(""),
    total_numeros: z.coerce.number().int().min(2, "Mínimo 2 números").max(10000, "Máximo 10.000 números"),
    preco_centavos: z.coerce.number().int().min(1, "Preço inválido").max(10_000_000),
    fim_vendas: z.string().datetime({ message: "Data inválida" }),
    data_sorteio: z.string().datetime({ message: "Data inválida" }),
    link_live: linkLive.optional().default(""),
  })
  .refine((r) => new Date(r.data_sorteio) >= new Date(r.fim_vendas), {
    message: "O sorteio deve ser depois do encerramento das vendas",
    path: ["data_sorteio"],
  });

export const premioSchema = z.object({
  id: uuidSchema.optional(),
  rifa_id: uuidSchema,
  colocacao: z.coerce.number().int().min(1).max(50),
  titulo: z.string().trim().min(2, "Informe o nome do prêmio").max(80),
  descricao: z.string().trim().max(300).optional().default(""),
  valor_centavos: z.coerce.number().int().min(0).max(100_000_000),
});

export const configSchema = z.object({
  pix_tipo: z.enum(["cpf", "cnpj", "email", "telefone", "aleatoria"]),
  pix_chave: z.string().trim().min(1, "Informe a chave Pix").max(77),
  recebedor_nome: z.string().trim().min(2, "Informe o nome").max(25, "Máximo 25 letras (limite do Pix)"),
  recebedor_cidade: z.string().trim().min(2, "Informe a cidade").max(15, "Máximo 15 letras (limite do Pix)"),
  whatsapp_contato: z.string().trim().max(30).optional().default(""),
  minutos_reserva: z.coerce.number().int().min(5, "Mínimo 5 minutos").max(1440, "Máximo 24 horas"),
  max_pendentes_por_pessoa: z.coerce.number().int().min(1).max(500),
});

/** "10,00" / "10.00" / "R$ 1.234,56" -> centavos */
export function reaisParaCentavos(s: string): number {
  const limpo = (s ?? "").replace(/[R$\s]/g, "");
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(limpo)) return NaN;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  return Math.round(Number(normal) * 100);
}

export function primeiroErro(e: z.ZodError): string {
  return e.issues[0]?.message ?? "Dados inválidos";
}
