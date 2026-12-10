import type { NextConfig } from "next";

/**
 * Cabeçalhos de segurança para TODAS as respostas (inclusive arquivos
 * estáticos). O CSP com nonce é aplicado no src/proxy.ts.
 */
const https = (process.env.SITE_URL ?? "").startsWith("https://");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  // O site é dinâmico (status dos números muda o tempo todo) e o CSP com nonce
  // exige renderização por requisição; por isso o modelo de cache novo fica desligado.
  cacheComponents: false,
  poweredByHeader: false,
  // Gera um servidor Node independente (útil para hospedar em casa / Docker).
  output: "standalone",
  // As fontes da imagem de divulgação são lidas do disco: garante que vão junto no build standalone.
  outputFileTracingIncludes: {
    "/admin/rifas/[id]/imagem": ["./assets/fonts/*.ttf"],
  },
  experimental: {
    serverActions: { bodySizeLimit: "6mb" }, // fotos de prêmios (o servidor limita a 5 MB)
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
