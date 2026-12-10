/**
 * Traduz os códigos de erro do banco (RAISE EXCEPTION 'CODIGO') para mensagens
 * amigáveis. Nunca mostramos o erro técnico cru ao cliente.
 */
const MENSAGENS: Record<string, string> = {
  RIFA_NAO_ENCONTRADA: "Rifa não encontrada.",
  VENDAS_ENCERRADAS: "As vendas desta rifa já foram encerradas.",
  PIX_NAO_CONFIGURADO: "O pagamento ainda não foi configurado. Tente mais tarde.",
  NUMEROS_INVALIDOS: "Algum número escolhido é inválido.",
  NUMERO_INDISPONIVEL: "Alguém acabou de pegar esse número.",
  LIMITE_PENDENTES: "Você atingiu o limite de números aguardando pagamento.",
  NOME_INVALIDO: "Informe seu nome (entre 2 e 60 letras).",
  TELEFONE_INVALIDO: "Informe um WhatsApp válido com DDD.",
  RESERVA_NAO_ENCONTRADA: "Reserva não encontrada.",
  RESERVA_EXPIRADA: "O prazo para pagamento terminou e os números foram liberados.",
  STATUS_INVALIDO: "Essa ação não é possível no status atual.",
  NAO_AUTORIZADO: "Acesso não autorizado.",
  SORTEIO_INICIADO: "O sorteio já começou; isso não pode mais ser alterado.",
  JA_SORTEADO: "Este prêmio já foi sorteado. O resultado não pode ser refeito.",
  VENDAS_EM_ANDAMENTO: "Encerre as vendas antes de sortear.",
  SEM_CONCORRENTES: "Não há números pagos para sortear.",
  PRECO_TRAVADO: "O preço não pode mudar depois da primeira reserva.",
  SLUG_TRAVADO: "O endereço da rifa não pode mudar depois de publicada.",
  TOTAL_INVALIDO: "A quantidade de números é menor que um número já reservado.",
  SEM_PREMIOS: "Cadastre pelo menos um prêmio antes de abrir a rifa.",
  DATA_INVALIDA: "A data de encerramento já passou.",
  TEM_RESERVAS: "Essa rifa já tem reservas.",
  NUMEROS_PERDIDOS: "O prazo venceu e parte dos números já é de outra pessoa.",
  PREMIO_NAO_ENCONTRADO: "Prêmio não encontrado.",
  CONFIRMACAO_INVALIDA: "Digite o nome da rifa exatamente como aparece para confirmar a exclusão.",
  RATE_LIMIT: "Muitas tentativas seguidas. Aguarde um minuto e tente de novo.",
};

export interface ErroBanco {
  message?: string;
  details?: string | null;
  code?: string;
}

export function codigoErro(e: ErroBanco | null | undefined): string {
  return e?.message && /^[A-Z_]+$/.test(e.message) ? e.message : "ERRO";
}

export function mensagemErro(e: ErroBanco | null | undefined): string {
  const codigo = codigoErro(e);
  if (codigo === "NUMERO_INDISPONIVEL" && e?.details) {
    const nums = e.details.split(",").join(", ");
    return `Ops! ${e.details.includes(",") ? "Os números" : "O número"} ${nums} acabou de ser reservado por outra pessoa. Escolha outro.`;
  }
  // Detalhes vindos do banco são textos fixos escritos por nós (seguros para mostrar)
  const detalhesSeguros = ["LIMITE_PENDENTES", "NUMEROS_INVALIDOS", "NUMEROS_PERDIDOS", "TOTAL_INVALIDO", "SEM_CONCORRENTES"];
  if (detalhesSeguros.includes(codigo) && e?.details) return e.details;
  return MENSAGENS[codigo] ?? "Algo deu errado. Tente novamente em instantes.";
}
