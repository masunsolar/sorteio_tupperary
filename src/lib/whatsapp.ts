/** Link wa.me com texto pronto (funciona no servidor e no navegador). */
export function linkWhatsApp(texto: string, telefone?: string | null) {
  return `https://wa.me/${(telefone ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`;
}
