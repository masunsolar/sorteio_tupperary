export interface Premio {
  id: string;
  colocacao: number;
  titulo: string;
  descricao: string | null;
  valor_centavos: number | null;
  foto_path: string | null;
}

export interface RifaPublica {
  id: string;
  slug: string;
  titulo: string;
  descricao: string | null;
  total_numeros: number;
  preco_centavos: number;
  fim_vendas: string;
  data_sorteio: string;
  link_live: string | null;
  status: "aberta" | "encerrada" | "sorteada";
  vendas_abertas: boolean;
  agora: string;
  premios: Premio[];
  reservados: number[];
  pagos: { n: number; nome: string }[];
  participantes: { nome: string; qtd: number }[];
  resultados: { colocacao: number; premio: string; numero: number; nome: string; sorteado_em: string }[];
}

export interface RifaResumo {
  slug: string;
  titulo: string;
  status: string;
  fim_vendas: string;
  data_sorteio: string;
  preco_centavos: number;
  total_numeros: number;
  vendas_abertas: boolean;
  foto_path: string | null;
  ocupados: number;
}

export type StatusReserva = "pendente" | "aguardando" | "paga" | "recusada" | "expirada" | "liberada";

export interface MinhaReserva {
  codigo: string;
  nome: string;
  numeros: number[];
  valor_centavos: number;
  status: StatusReserva;
  origem: "site" | "manual";
  expira_em: string | null;
  criado_em: string;
  agora: string;
  rifa: {
    slug: string; titulo: string; status: string; fim_vendas: string; data_sorteio: string;
    link_live: string | null; total_numeros: number; qtd_premios: number; qtd_sorteados: number;
  };
  pix: { chave: string; tipo: string; nome: string; cidade: string } | null;
  whatsapp_contato: string | null;
  premios_ganhos: { colocacao: number; premio: string; numero: number }[];
}
