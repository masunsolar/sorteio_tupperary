import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { sessaoAdmin } from "@/lib/admin";
import { buscarRifa } from "@/lib/dados";
import { env } from "@/lib/env";
import { ALTURA, ArteDivulgacao, LARGURA } from "@/lib/imagem-divulgacao";
import { MARCA } from "@/lib/marca";
import { urlFoto } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validacao";

// As fontes não mudam: lê uma vez só (TTF: o gerador não aceita WOFF2 e lê TTF mais rápido)
const pasta = join(process.cwd(), "assets/fonts");
const fontes = Promise.all([
  readFile(join(pasta, "fredoka-latin-700-normal.ttf")),
  readFile(join(pasta, "nunito-latin-700-normal.ttf")),
  readFile(join(pasta, "nunito-latin-800-normal.ttf")),
]);

/** Foto do prêmio → PNG quadrado pequeno (o gerador não lê WebP). Falhou? Fica sem foto. */
async function fotoPng(path: string | null): Promise<string | null> {
  const url = urlFoto(path);
  if (!url) return null;
  try {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const png = await sharp(Buffer.from(await r.arrayBuffer()), { limitInputPixels: 40_000_000 })
      .resize(300, 300, { fit: "cover" })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const sb = await sessaoAdmin();
  if (!sb) return new Response("Não autorizado", { status: 401 });

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return new Response("Não encontrada", { status: 404 });
  const { data: adm } = await sb.rpc("admin_rifa", { p_id: id });
  if (!adm) return new Response("Não encontrada", { status: 404 });

  // Daqui em diante só dados PÚBLICOS (nomes curtos, sem telefone)
  const rifa = await buscarRifa((adm as { slug: string }).slug);
  if (!rifa) return new Response("Publique a rifa para gerar a imagem.", { status: 409 });

  const [fredoka, nunito7, nunito8] = await fontes;
  const fotos = await Promise.all(rifa.premios.slice(0, 5).map((p) => fotoPng(p.foto_path)));
  const url = `${env.siteUrl.replace(/^https?:\/\//, "")}/r/${rifa.slug}`;

  return new ImageResponse(
    <ArteDivulgacao rifa={rifa} dona={MARCA.dona} marca={MARCA.nome} url={url} fotos={fotos} agora={new Date()} />,
    {
      width: LARGURA,
      height: ALTURA,
      fonts: [
        { name: "Fredoka", data: fredoka, weight: 700, style: "normal" },
        { name: "Nunito", data: nunito7, weight: 700, style: "normal" },
        { name: "Nunito", data: nunito8, weight: 800, style: "normal" },
      ],
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="rifa-${rifa.slug}.png"`,
      },
    },
  );
}
