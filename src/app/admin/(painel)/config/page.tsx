import QRCode from "qrcode";
import { exigirAdmin } from "@/lib/admin";
import { gerarPixCopiaECola } from "@/lib/pix";
import { FormConfig, type ConfigAdmin } from "../componentes";

export default async function Config() {
  const sb = await exigirAdmin();
  const { data } = await sb.rpc("admin_config");
  const c = data as ConfigAdmin;

  let teste: { codigo: string; qr: string } | null = null;
  if (c.pix_chave && c.recebedor_nome && c.recebedor_cidade) {
    const codigo = gerarPixCopiaECola({ chave: c.pix_chave, nome: c.recebedor_nome, cidade: c.recebedor_cidade, valorCentavos: 1, txid: "TESTE" });
    teste = { codigo, qr: await QRCode.toDataURL(codigo, { margin: 1, width: 360 }) };
  }

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-titulo text-3xl font-bold text-roxo-800">Configurações</h1>
      <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-roxo-100">
        <FormConfig c={c} />
      </section>
      {teste && (
        <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-roxo-100">
          <h2 className="font-titulo text-xl font-bold text-roxo-800">Teste seu Pix (R$ 0,01)</h2>
          <p className="text-sm text-roxo-900/75">
            Antes de divulgar, pague este Pix de 1 centavo pelo app de outro banco e confira se aparece o seu nome. Se aparecer, está tudo certo.
          </p>
          <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={teste.qr} alt="QR Code de teste" className="size-44 rounded-xl ring-1 ring-roxo-100" />
            <textarea readOnly value={teste.codigo} rows={4} className="w-full rounded-xl border-2 border-roxo-200 bg-roxo-50 p-2 font-mono text-xs break-all" aria-label="Pix copia e cola de teste" />
          </div>
        </section>
      )}
    </div>
  );
}
