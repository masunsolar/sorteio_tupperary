"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Resultado } from "@/lib/admin";
import { isoParaLocal } from "@/lib/formato";
import { excluirRifaAction, salvarConfigAction, salvarPremioAction, salvarRifaAction } from "./acoes";
import { TextoBotao } from "@/components/Carregando";

/**
 * Como useActionState, mas envia via onSubmit: assim o React NÃO limpa o
 * formulário (o comportamento padrão de <form action> apaga o que foi
 * digitado, inclusive quando dá erro de validação).
 */
export function useAcaoForm<S>(acao: (anterior: S | null, f: FormData) => Promise<S>) {
  const [estado, despachar, pendente] = useActionState(acao, null);
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    startTransition(() => despachar(dados));
  };
  return [estado, onSubmit, pendente] as const;
}

export const campo = "min-h-12 w-full rounded-xl border-2 border-roxo-200 bg-white px-3 text-base outline-none focus:border-roxo-500";
export const rotulo = "flex flex-col gap-1 text-sm font-bold text-roxo-900";

export function Mensagem({ r }: { r: Resultado<unknown> | null | undefined }) {
  if (!r) return null;
  if (r.ok) return r.msg ? <p role="status" className="rounded-xl bg-verde-100 p-3 text-sm font-bold text-verde-700">{r.msg}</p> : null;
  return <p role="alert" className="rounded-xl bg-magenta-100 p-3 text-sm font-bold text-magenta-700">{r.erro}</p>;
}

/** Botão que chama uma server action, pede confirmação e atualiza a tela. */
export function BotaoAcao({
  acao,
  children,
  confirmar,
  cor = "roxo",
  pequeno = false,
  aoConcluir,
}: {
  acao: () => Promise<Resultado<unknown>>;
  children: React.ReactNode;
  confirmar?: string;
  cor?: "roxo" | "verde" | "magenta" | "neutro";
  pequeno?: boolean;
  aoConcluir?: (r: Resultado<unknown>) => void;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const cores = {
    roxo: "bg-roxo-600 text-white",
    verde: "bg-verde-700 text-white",
    magenta: "bg-magenta-600 text-white",
    neutro: "bg-white text-roxo-800 ring-2 ring-roxo-200",
  };
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        disabled={pendente}
        aria-busy={pendente}
        onClick={() => {
          if (confirmar && !window.confirm(confirmar)) return;
          setErro(null);
          iniciar(async () => {
            const r = await acao();
            if (!r.ok) setErro(r.erro);
            aoConcluir?.(r);
            router.refresh();
          });
        }}
        className={`${pequeno ? "min-h-10 px-3 text-sm" : "min-h-12 px-4"} rounded-xl font-bold disabled:opacity-50 ${cores[cor]}`}
      >
        <TextoBotao pendente={pendente} texto="Aguarde…">{children}</TextoBotao>
      </button>
      {erro && <span role="alert" className="max-w-xs text-xs font-bold text-magenta-700">{erro}</span>}
    </span>
  );
}

// ------------------------------------------------------------------ Rifa
export interface RifaAdmin {
  id: string;
  slug: string;
  titulo: string;
  descricao: string | null;
  total_numeros: number;
  preco_centavos: number;
  fim_vendas: string;
  data_sorteio: string;
  link_live: string | null;
  status: string;
  tem_reservas: boolean;
  sorteio_iniciado: boolean;
}

function slugify(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export function FormRifa({ rifa }: { rifa?: RifaAdmin }) {
  const [estado, acao, enviando] = useAcaoForm(salvarRifaAction);
  const [titulo, setTitulo] = useState(rifa?.titulo ?? "");
  const [slug, setSlug] = useState(rifa?.slug ?? "");
  const [slugManual, setSlugManual] = useState(!!rifa);
  const travadoSlug = !!rifa && rifa.status !== "rascunho";
  const travadoPreco = !!rifa?.tem_reservas;
  const soDescricao = !!rifa?.sorteio_iniciado || rifa?.status === "sorteada";

  return (
    <form onSubmit={acao} className="grid gap-4 sm:grid-cols-2">
      {rifa && <input type="hidden" name="id" value={rifa.id} />}
      <label className={`${rotulo} sm:col-span-2`}>
        Título
        <input
          name="titulo"
          required
          maxLength={80}
          className={campo}
          value={titulo}
          disabled={soDescricao}
          onChange={(e) => {
            setTitulo(e.target.value);
            if (!slugManual) setSlug(slugify(e.target.value));
          }}
          placeholder="Número da Sorte de Natal"
        />
      </label>
      <label className={`${rotulo} sm:col-span-2`}>
        Endereço do link: /r/<span className="text-roxo-600">{slug || "…"}</span>
        <input
          name="slug"
          required
          className={campo}
          value={slug}
          readOnly={travadoSlug}
          disabled={soDescricao}
          onChange={(e) => {
            setSlugManual(true);
            setSlug(slugify(e.target.value));
          }}
        />
        {travadoSlug && <span className="font-normal text-roxo-900/60">Não muda depois de publicada (os links já foram divulgados).</span>}
      </label>
      <label className={`${rotulo} sm:col-span-2`}>
        Descrição (opcional)
        <textarea name="descricao" maxLength={1000} rows={3} defaultValue={rifa?.descricao ?? ""} className={`${campo} py-2`} />
      </label>
      <label className={rotulo}>
        Quantidade de números
        <input name="total_numeros" type="number" min={2} max={10000} required defaultValue={rifa?.total_numeros ?? 60} className={campo} disabled={soDescricao} />
      </label>
      <label className={rotulo}>
        Preço de cada número (R$)
        <input
          name="preco"
          inputMode="decimal"
          required
          defaultValue={rifa ? (rifa.preco_centavos / 100).toFixed(2).replace(".", ",") : "10,00"}
          className={campo}
          readOnly={travadoPreco}
          disabled={soDescricao}
        />
        {travadoPreco && <span className="font-normal text-roxo-900/60">Travado: já existem reservas.</span>}
      </label>
      <label className={rotulo}>
        Fim das vendas (horário de Brasília)
        <input name="fim_vendas" type="datetime-local" required defaultValue={isoParaLocal(rifa?.fim_vendas)} className={campo} disabled={soDescricao} />
      </label>
      <label className={rotulo}>
        Data e hora do sorteio
        <input name="data_sorteio" type="datetime-local" required defaultValue={isoParaLocal(rifa?.data_sorteio)} className={campo} disabled={soDescricao} />
      </label>
      <label className={`${rotulo} sm:col-span-2`}>
        Link da live (Instagram, YouTube…)
        <input name="link_live" type="url" placeholder="https://" defaultValue={rifa?.link_live ?? ""} className={campo} />
      </label>
      {soDescricao && (
        <>
          {/* Campos desabilitados não são enviados: mandamos os valores atuais escondidos */}
          <input type="hidden" name="titulo" value={rifa!.titulo} />
          <input type="hidden" name="slug" value={rifa!.slug} />
          <input type="hidden" name="total_numeros" value={rifa!.total_numeros} />
          <input type="hidden" name="preco" value={(rifa!.preco_centavos / 100).toFixed(2)} />
          <input type="hidden" name="fim_vendas" value={isoParaLocal(rifa!.fim_vendas)} />
          <input type="hidden" name="data_sorteio" value={isoParaLocal(rifa!.data_sorteio)} />
        </>
      )}
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Mensagem r={estado} />
        <button disabled={enviando} aria-busy={enviando} className="min-h-12 rounded-2xl bg-roxo-600 font-bold text-white disabled:opacity-60">
          <TextoBotao pendente={enviando} texto="Salvando…">{rifa ? "Salvar alterações" : "Criar rifa"}</TextoBotao>
        </button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ Prêmio
export interface PremioAdmin {
  id: string;
  colocacao: number;
  titulo: string;
  descricao: string | null;
  valor_centavos: number | null;
  foto_path: string | null;
  sorteado: boolean;
}

export function FormPremio({ rifaId, premio, proximaColocacao, fotoUrl, bloqueado }: {
  rifaId: string;
  premio?: PremioAdmin;
  proximaColocacao?: number;
  fotoUrl?: string | null;
  bloqueado?: boolean;
}) {
  const [estado, acao, enviando] = useAcaoForm(salvarPremioAction);
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <form onSubmit={acao} className="grid gap-3 sm:grid-cols-[160px_1fr]">
      <input type="hidden" name="rifa_id" value={rifaId} />
      {premio && <input type="hidden" name="id" value={premio.id} />}
      {premio?.foto_path && <input type="hidden" name="foto_antiga" value={premio.foto_path} />}
      <label className="flex cursor-pointer flex-col gap-1 text-sm font-bold text-roxo-900">
        <span className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-2xl bg-roxo-100 ring-2 ring-dashed ring-roxo-200">
          {preview || fotoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview ?? fotoUrl!} alt="" className="size-full object-cover" />
          ) : (
            <span className="text-center text-xs text-roxo-700">📷<br />Toque para<br />escolher foto</span>
          )}
        </span>
        <input
          type="file"
          name="foto"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="sr-only"
          disabled={bloqueado}
          onChange={(e) => {
            const f = e.target.files?.[0];
            setPreview(f ? URL.createObjectURL(f) : null);
          }}
        />
        <span className="text-xs font-normal text-roxo-900/60">JPG, PNG ou WebP até 5 MB</span>
      </label>
      <div className="grid gap-3 sm:grid-cols-[90px_1fr]">
        <label className={rotulo}>
          Colocação
          <input name="colocacao" type="number" min={1} max={50} required defaultValue={premio?.colocacao ?? proximaColocacao ?? 1} className={campo} disabled={bloqueado} />
        </label>
        <label className={rotulo}>
          Nome do prêmio
          <input name="titulo" required maxLength={80} defaultValue={premio?.titulo ?? ""} className={campo} disabled={bloqueado} placeholder="Kit 3 tigelas vermelhas" />
        </label>
        <label className={`${rotulo} sm:col-span-2`}>
          Detalhes (tamanhos, cores…)
          <input name="descricao" maxLength={300} defaultValue={premio?.descricao ?? ""} className={campo} disabled={bloqueado} placeholder="600 ml, 1 L e 1,2 L" />
        </label>
        <label className={rotulo}>
          Valor (R$)
          <input name="valor" inputMode="decimal" defaultValue={premio?.valor_centavos ? (premio.valor_centavos / 100).toFixed(2).replace(".", ",") : ""} className={campo} disabled={bloqueado} placeholder="214,70" />
        </label>
        <div className="flex flex-col justify-end gap-2">
          <Mensagem r={estado} />
          {!bloqueado && (
            <button disabled={enviando} aria-busy={enviando} className="min-h-12 rounded-xl bg-roxo-600 px-4 font-bold text-white disabled:opacity-60">
              <TextoBotao pendente={enviando} texto={preview ? "Enviando foto…" : "Salvando…"}>{premio ? "Salvar prêmio" : "Adicionar prêmio"}</TextoBotao>
            </button>
          )}
        </div>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ Configurações
export interface ConfigAdmin {
  pix_tipo: string | null;
  pix_chave: string | null;
  recebedor_nome: string | null;
  recebedor_cidade: string | null;
  whatsapp_contato: string | null;
  minutos_reserva: number;
  max_pendentes_por_pessoa: number;
}

export function FormConfig({ c }: { c: ConfigAdmin }) {
  const [estado, acao, enviando] = useAcaoForm(salvarConfigAction);
  return (
    <form onSubmit={acao} className="grid gap-4 sm:grid-cols-2">
      <label className={rotulo}>
        Tipo da chave Pix
        <select name="pix_tipo" defaultValue={c.pix_tipo ?? "telefone"} className={campo}>
          <option value="telefone">Celular</option>
          <option value="cpf">CPF</option>
          <option value="cnpj">CNPJ</option>
          <option value="email">E-mail</option>
          <option value="aleatoria">Chave aleatória</option>
        </select>
      </label>
      <label className={rotulo}>
        Chave Pix
        <input name="pix_chave" required defaultValue={c.pix_chave?.replace(/^\+55/, "") ?? ""} className={campo} placeholder="(18) 98124-2910" />
      </label>
      <label className={rotulo}>
        Nome de quem recebe (como no banco)
        <input name="recebedor_nome" required maxLength={25} defaultValue={c.recebedor_nome ?? ""} className={campo} />
      </label>
      <label className={rotulo}>
        Cidade
        <input name="recebedor_cidade" required maxLength={15} defaultValue={c.recebedor_cidade ?? ""} className={campo} />
      </label>
      <label className={rotulo}>
        WhatsApp para os clientes falarem com você
        <input name="whatsapp_contato" type="tel" defaultValue={c.whatsapp_contato?.replace(/^55/, "") ?? ""} className={campo} placeholder="(18) 98124-2910" />
      </label>
      <label className={rotulo}>
        Minutos para pagar antes de liberar o número
        <input name="minutos_reserva" type="number" min={5} max={1440} required defaultValue={c.minutos_reserva} className={campo} />
      </label>
      <label className={rotulo}>
        Máximo de números aguardando pagamento por pessoa
        <input name="max_pendentes_por_pessoa" type="number" min={1} max={500} required defaultValue={c.max_pendentes_por_pessoa} className={campo} />
      </label>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Mensagem r={estado?.ok ? { ok: true, msg: "Configurações salvas!" } : estado} />
        <button disabled={enviando} aria-busy={enviando} className="min-h-12 rounded-2xl bg-roxo-600 font-bold text-white disabled:opacity-60">
          <TextoBotao pendente={enviando} texto="Salvando…">Salvar configurações</TextoBotao>
        </button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ Excluir rifa
/**
 * Zona de perigo no fim da página. Sem reservas: um toque + confirmação.
 * Com reservas: precisa digitar o nome da rifa (o banco confere de novo).
 */
export function ExcluirRifa({ rifa, qtdReservas }: { rifa: Pick<RifaAdmin, "id" | "titulo" | "status" | "sorteio_iniciado">; qtdReservas: number }) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const confere = texto.trim().toLowerCase() === rifa.titulo.trim().toLowerCase();

  if (rifa.sorteio_iniciado || rifa.status === "sorteada") {
    return (
      <p className="text-sm text-roxo-900/70">
        Esta rifa já foi sorteada e não pode ser excluída: o resultado fica registrado para sempre (é o que garante que ninguém refaz um sorteio).
      </p>
    );
  }
  if (qtdReservas === 0) {
    return (
      <BotaoAcao cor="neutro" acao={excluirRifaAction.bind(null, rifa.id, undefined)} confirmar={`Excluir a rifa “${rifa.titulo}” de vez?`}>
        Excluir rifa
      </BotaoAcao>
    );
  }
  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="min-h-12 self-start rounded-xl bg-white px-4 font-bold text-magenta-700 ring-2 ring-magenta-500/40">
        Excluir rifa…
      </button>
    );
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!confere) return;
        setErro(null);
        iniciar(async () => {
          const r = await excluirRifaAction(rifa.id, texto);
          if (!r.ok) setErro(r.erro);
        });
      }}
    >
      <p className="rounded-xl bg-magenta-100 p-3 text-sm font-semibold text-magenta-700">
        Esta rifa tem {qtdReservas} {qtdReservas === 1 ? "reserva" : "reservas"}. Ao excluir, as reservas e os links “meus números” das
        clientes deixam de existir. Se alguém já pagou, combine a devolução antes. Não dá para desfazer.
      </p>
      <label className={rotulo}>
        <span>
          Para confirmar, digite o nome da rifa: <strong className="select-all">{rifa.titulo}</strong>
        </span>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" className={campo} aria-label="Nome da rifa para confirmar" />
      </label>
      {erro && <p role="alert" className="text-sm font-bold text-magenta-700">{erro}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => { setAberto(false); setTexto(""); }} className="min-h-12 flex-1 rounded-xl bg-white font-bold text-roxo-700 ring-2 ring-roxo-200">
          Cancelar
        </button>
        <button type="submit" disabled={!confere || pendente} aria-busy={pendente} className="min-h-12 flex-1 rounded-xl bg-magenta-600 font-bold text-white disabled:opacity-40">
          <TextoBotao pendente={pendente} texto="Excluindo…">Excluir de vez</TextoBotao>
        </button>
      </div>
    </form>
  );
}
