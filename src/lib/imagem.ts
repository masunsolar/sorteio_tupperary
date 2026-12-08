import "server-only";
import sharp, { type Metadata } from "sharp";

const MAX_BYTES = 5 * 1024 * 1024;
const FORMATOS = new Set(["jpeg", "png", "webp", "heif", "avif", "gif"]);

/**
 * Valida e RE-CODIFICA a foto. Nunca confiamos na extensão ou no tipo
 * informado pelo navegador: o sharp decodifica os pixels de verdade.
 * Sai um WebP novo, sem metadados (EXIF/GPS) e sem nada "escondido".
 */
export async function processarFoto(arquivo: File): Promise<Buffer> {
  if (!(arquivo instanceof File) || arquivo.size === 0) throw erro("Escolha uma foto.");
  if (arquivo.size > MAX_BYTES) throw erro("A foto passa de 5 MB. Escolha uma menor.");

  const entrada = Buffer.from(await arquivo.arrayBuffer());
  let meta: Metadata;
  try {
    // limitInputPixels: protege contra "bombas" de descompressão (imagem gigante disfarçada).
    meta = await sharp(entrada, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw erro("Arquivo não é uma imagem válida.");
  }
  if (!meta.format || !FORMATOS.has(meta.format)) throw erro("Formato não suportado. Use JPG, PNG ou WebP.");

  return sharp(entrada, { limitInputPixels: 40_000_000, animated: false })
    .rotate() // aplica a orientação do celular e descarta o EXIF
    .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

function erro(msg: string) {
  return Object.assign(new Error(msg), { amigavel: msg });
}
