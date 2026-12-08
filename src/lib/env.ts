import "server-only";

/**
 * Variáveis de ambiente lidas SÓ no servidor. Nada aqui tem prefixo
 * NEXT_PUBLIC_, então nunca vai parar no JavaScript do navegador.
 */
function obrigatoria(nome: string): string {
  const v = process.env[nome];
  if (!v) throw new Error(`Variável de ambiente ${nome} não configurada`);
  return v;
}

export const env = {
  get supabaseUrl() {
    return obrigatoria("SUPABASE_URL");
  },
  /** Chave publicável: usada só no login da administradora (sujeita ao RLS). */
  get supabasePublishableKey() {
    return obrigatoria("SUPABASE_PUBLISHABLE_KEY");
  },
  /** Chave secreta: só executa as funções pub_* (não serve para admin). */
  get supabaseSecretKey() {
    return obrigatoria("SUPABASE_SECRET_KEY");
  },
  /** Segredo para "embaralhar" IPs no rate limit (não guardamos IP puro). */
  get hashSalt() {
    return obrigatoria("RATE_LIMIT_SALT");
  },
  /** URL pública do site (ex.: https://numerodasorte.com.br), usada em links. */
  get siteUrl() {
    return (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  },
  /** Quantos proxies confiáveis estão na frente do app (para ler o IP real). */
  /** Cabeçalho com o IP real definido pelo seu proxy (ex.: "cf-connecting-ip"). Opcional. */
  get cabecalhoIp() {
    return process.env.IP_HEADER?.toLowerCase() || null;
  },
  get proxiesConfiaveis() {
    return Number(process.env.TRUSTED_PROXY_COUNT ?? "1");
  },
};
