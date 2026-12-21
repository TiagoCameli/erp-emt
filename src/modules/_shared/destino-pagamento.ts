/**
 * Para onde vai o dinheiro de um pagamento: chave Pix e/ou conta bancária de
 * quem recebe (fornecedor ou colaborador).
 *
 * Existe porque quem aprova pelo link do WhatsApp precisa ver o destino antes
 * de liberar: aprovar um valor certo para a chave errada é o erro que custa
 * caro. Função pura, sem React, para a mensagem e as telas montarem igual.
 *
 * Sem 'use server': é só dado, importável por Server e Client Components.
 */

/**
 * Teto do campo "Dados para pagamento" do lançamento, o mesmo check do banco
 * (lancamentos_dados_pagamento_tamanho).
 */
export const MAX_DADOS_PAGAMENTO = 500;

/** Dados bancários como estão no cadastro (fornecedor ou colaborador). */
export interface DadosBancarios {
  chavePix: string | null;
  banco: string | null;
  agencia: string | null;
  conta: string | null;
  tipoConta: string | null;
}

/** De onde o destino saiu, para a tela dizer se é do cadastro ou da observação. */
export type OrigemDestino = "lancamento" | "cadastro" | "observacao";

export interface DestinoPagamento {
  /**
   * O que foi escrito no campo "Dados para pagamento" do lançamento: texto
   * livre (Pix, conta, linha digitável). Quando existe, é o destino inteiro.
   */
  informado?: string | null;
  /** Chave Pix, sem o rótulo. */
  pix: string | null;
  /** "Banco do Brasil · Ag 1234 · CC 5678-9", sem o rótulo. */
  conta: string | null;
  origem: OrigemDestino;
}

function limpo(valor: string | null | undefined): string | null {
  const texto = valor?.trim() ?? "";
  return texto.length > 0 ? texto : null;
}

const SIGLA_TIPO_CONTA: Record<string, string> = {
  corrente: "CC",
  poupanca: "Poupança",
};

/** Banco, agência e conta numa linha. Null quando não há conta. */
export function descreverConta(dados: DadosBancarios): string | null {
  const conta = limpo(dados.conta);
  // Sem número de conta não há para onde transferir: banco e agência sozinhos
  // não descrevem destino nenhum e só dariam falsa segurança.
  if (!conta) return null;
  const partes: string[] = [];
  const banco = limpo(dados.banco);
  const agencia = limpo(dados.agencia);
  if (banco) partes.push(banco);
  if (agencia) partes.push(`Ag ${agencia}`);
  const tipo = dados.tipoConta ? SIGLA_TIPO_CONTA[dados.tipoConta] : undefined;
  partes.push(`${tipo ?? "Conta"} ${conta}`);
  return partes.join(" · ");
}

/**
 * Chave Pix escrita na observação do lançamento ("CHAVE PIX: 68 99939-1370
 * CLESIO. NF 4858 ..."). É como Compras passa a chave hoje, antes de o cadastro
 * do fornecedor ter o campo.
 *
 * Para no primeiro ponto seguido de espaço, ponto e vírgula, quebra de linha ou
 * " - ", que é onde a observação passa para o próximo assunto. Ponto sem espaço
 * continua (email, CNPJ com pontos).
 */
export function pixDaObservacao(observacoes: string | null): string | null {
  if (!observacoes) return null;
  const achado = /\bpix\s*[:\-]\s*(.+?)(?=\.\s|;|\n|\s-\s|$)/i.exec(observacoes);
  if (!achado) return null;
  const chave = achado[1].replace(/[.,]+$/, "").trim();
  return chave.length > 0 ? chave : null;
}

/**
 * Destino do pagamento, nesta ordem:
 * 1. "Dados para pagamento" escrito no próprio lançamento (manda sobre tudo:
 *    é o destino deste pagamento, não o padrão do fornecedor);
 * 2. cadastro de quem recebe (fornecedor ou colaborador);
 * 3. chave Pix escrita na observação do lançamento.
 * Null quando ninguém diz.
 */
export function destinoDoPagamento(
  dados: DadosBancarios | null,
  observacoes: string | null,
  informado: string | null = null,
): DestinoPagamento | null {
  const doLancamento = limpo(informado);
  if (doLancamento) {
    return { informado: doLancamento, pix: null, conta: null, origem: "lancamento" };
  }
  if (dados) {
    const pix = limpo(dados.chavePix);
    const conta = descreverConta(dados);
    if (pix || conta) return { pix, conta, origem: "cadastro" };
  }
  const pix = pixDaObservacao(observacoes);
  if (pix) return { pix, conta: null, origem: "observacao" };
  return null;
}

/** Texto único para mensagem e célula: "Pix X · Banco Y · Ag Z · CC W". */
export function textoDestino(destino: DestinoPagamento | null): string | null {
  if (!destino) return null;
  if (destino.informado) return destino.informado;
  const partes: string[] = [];
  if (destino.pix) partes.push(`Pix ${destino.pix}`);
  if (destino.conta) partes.push(destino.conta);
  return partes.length > 0 ? partes.join(" · ") : null;
}
