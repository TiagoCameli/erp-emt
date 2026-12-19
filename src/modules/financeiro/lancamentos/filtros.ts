import { mesParaCompetencia } from "@/lib/formatadores";
import {
  lerCatalogoDaUrl,
  lerListaDaUrl,
  lerUuidsDaUrl,
  MAX_ITENS_FILTRO,
} from "@/modules/financeiro/_shared/listas-na-url";
import type { ListarLancamentosParams } from "@/modules/financeiro/lancamentos/queries";
import { lerRecorte } from "@/modules/financeiro/lancamentos/recorte";
import { NATUREZAS_CATEGORIA } from "@/modules/financeiro/lancamentos/natureza-no-embed";
import {
  lerOrdenacao,
  type DirecaoOrdem,
  type OrdemLancamentos,
} from "@/modules/financeiro/lancamentos/ordenacao";
import {
  FILTROS_ATRASO,
  FILTROS_REVISAO,
  ORIGENS_LANCAMENTO,
} from "@/modules/financeiro/lancamentos/schemas";
import type {
  StatusLancamento,
  TipoLancamento,
} from "@/modules/financeiro/_shared/formato";

/**
 * Contrato da URL da listagem de lançamentos: o que cada parâmetro significa,
 * como é validado e o que a barra de filtros mostra de volta.
 *
 * Mora aqui, e não dentro da página, porque a exportação para Excel precisa ler
 * EXATAMENTE os mesmos filtros que a lista está mostrando. Duas leituras da URL
 * divergem no primeiro filtro que alguém acrescenta de um lado só, e aí a
 * planilha sai com um conjunto diferente do que está na tela — o pior defeito
 * possível num relatório de dinheiro. É o mesmo motivo pelo qual
 * `listarIdsLancamentosFiltrados` reusa `listarLancamentos` em vez de montar uma
 * segunda consulta.
 *
 * Módulo puro: nada de banco e nada de React, então é testável direto.
 */

/** searchParams do App Router, do jeito que chegam na página. */
export type ParametrosUrl = Record<string, string | string[] | undefined>;

/** Filtros do banco, sem paginação (quem pagina decide o tamanho). */
export type FiltrosLancamentos = Omit<
  ListarLancamentosParams,
  "pagina" | "tamanho"
>;

/**
 * Valores atuais dos filtros, do jeito que vivem na URL (string vazia = sem
 * filtro). Um objeto só em vez de vinte props soltas: a listagem tem muito
 * filtro, e assim a assinatura da tabela não vira uma lista de vinte strings
 * iguais.
 */
export interface ValoresFiltrosLancamentos {
  busca: string;
  tipo: string;
  status: string;
  /** Mês de referência, no formato do input (yyyy-MM). */
  /** Mês exato de um link antigo (`?mes=`). A barra usa a janela abaixo. */
  mes: string;
  /** A janela de mês de referência que a barra mostra e escreve. */
  competenciaDe: string;
  competenciaAte: string;
  /** Estado da revisão (em_revisao, sem_conta, parcial, revisado). */
  revisao: string;
  /** Situação de atraso das parcelas (vencido, a_vencer). */
  atraso: string;
  origem: string[];
  /**
   * Escolhas de múltipla marcação, na ordem de escolha. Vazio = todos.
   *
   * Viraram lista porque o relatório de custo por centro de custo passou a
   * filtrar vários de cada um, e o clique numa barra dele abre ESTA lista: com um
   * valor só aqui, o drill de "três fornecedores" abriria uma lista maior que a
   * célula clicada, sem dizer que abriu.
   */
  fornecedores: string[];
  categorias: string[];
  /** "1" quando os lançamentos SEM categoria estão incluídos. */
  semCategoria: string;
  centros: string[];
  /** Raízes escolhidas "sem etapa" (`centro_raiz=`). */
  centrosSemEtapa: string[];
  formas: string[];
  /** "1" quando os lançamentos SEM forma de pagamento estão incluídos. */
  semForma: string;
  /** Status literais aceitos, quando o recorte vem de um relatório. */
  statusIn: string[];
  conta: string[];
  valorDe: string;
  valorAte: string;
  vencDe: string;
  vencAte: string;
  compraDe: string;
  compraAte: string;
  criadoDe: string;
  criadoAte: string;
  /** "1" quando cancelados estão fora da lista, "" quando entram. */
  semCancelado: string;
  /** "1" quando previstos estão fora da lista, "" quando entram. */
  semPrevisto: string;
  /** Naturezas de categoria aceitas (`natureza=`), quando vêm de um drill. */
  naturezas: string[];
  /** "1" quando a movimentação está fora (pela categoria do rateio). */
  semMovimentacao: string;
  /** "1" quando o investimento (CAPEX) está fora (pela categoria do rateio). */
  semInvestimento: string;
  /** A fatia de parcela recortada por um relatório, como veio na URL. */
  recorte: string;
  /** Faixa de MÊS DE REFERÊNCIA, como data yyyy-MM-dd. */
  /** Meses de referência exatos escolhidos, como vieram na URL (yyyy-MM-dd). */
  compIn: string[];
  compDe: string;
  compAte: string;
  /**
   * Ordenação em vigor, já validada. Diferente dos outros valores, estes NUNCA
   * são string vazia: sem escolha na URL eles vêm com o padrão, porque a tabela
   * precisa marcar alguma coluna como ordenada.
   */
  ordem: OrdemLancamentos;
  direcao: DirecaoOrdem;
}

/** Leitura completa da URL: o que vai ao banco e o que volta para a tela. */
export interface LeituraFiltrosLancamentos {
  filtros: FiltrosLancamentos;
  /**
   * Só o que passou na validação chega na tela: filtro inválido na URL não pode
   * aparecer preenchido na barra como se estivesse valendo.
   */
  valores: ValoresFiltrosLancamentos;
  /** Página em base 0, como o banco espera (a URL conta a partir de 1). */
  pagina: number;
  tamanho: number;
}

const TIPOS_VALIDOS: TipoLancamento[] = ["a_pagar", "a_receber"];

/**
 * O tipo com que a tela abre quando ninguém escolheu.
 *
 * `a_pagar` porque é a leitura de quase toda a base: 5.957 dos 6.041 lançamentos
 * em 21/08/2026. Exportado porque a tabela precisa saber qual é o padrão para
 * decidir se o filtro conta como "ativo" na barra.
 */
export const TIPO_PADRAO: TipoLancamento = "a_pagar";
const STATUS_VALIDOS: StatusLancamento[] = [
  "previsto",
  "a_pagar",
  "aprovado",
  "pago",
  "cancelado",
];
export const TAMANHO_PADRAO = 25;

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Teto do filtro de valor: o mesmo da coluna NUMERIC(14,2). */
const VALOR_MAXIMO = 999999999999.99;

/** Lê e valida um parâmetro de filtro contra a lista de valores aceitos. */
function parametroValido<T extends string>(
  valor: string | string[] | undefined,
  validos: readonly T[],
): T | undefined {
  if (typeof valor !== "string") return undefined;
  return (validos as readonly string[]).includes(valor)
    ? (valor as T)
    : undefined;
}

/** Data yyyy-MM-dd vinda da URL, ou undefined se não for uma data. */
function parametroData(
  valor: string | string[] | undefined,
): string | undefined {
  if (typeof valor !== "string" || !DATA_ISO.test(valor)) return undefined;
  return Number.isNaN(new Date(valor).getTime()) ? undefined : valor;
}

/** Valor monetário vindo da URL (não negativo, dentro da coluna do banco). */
function parametroValor(
  valor: string | string[] | undefined,
): number | undefined {
  if (typeof valor !== "string" || valor.trim() === "") return undefined;
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero < 0 || numero > VALOR_MAXIMO) {
    return undefined;
  }
  return numero;
}

/**
 * Período com as duas pontas na ordem certa. Período invertido (de > ate) é
 * trocado de lado, senão a lista vem vazia sem explicação nenhuma.
 */
function periodo(
  inicio: string | string[] | undefined,
  fim: string | string[] | undefined,
): { de?: string; ate?: string } {
  let de = parametroData(inicio);
  let ate = parametroData(fim);
  if (de && ate && de > ate) [de, ate] = [ate, de];
  return { de, ate };
}

/** Faixa de valor com as pontas na ordem certa, pelo mesmo motivo do período. */
function faixaValor(
  inicio: string | string[] | undefined,
  fim: string | string[] | undefined,
): { de?: number; ate?: number } {
  let de = parametroValor(inicio);
  let ate = parametroValor(fim);
  if (de !== undefined && ate !== undefined && de > ate) [de, ate] = [ate, de];
  return { de, ate };
}

/** Texto do filtro para a tela, só quando o parâmetro passou na validação. */
function texto(valor: string | number | undefined): string {
  return valor === undefined ? "" : String(valor);
}

/**
 * Reconstrói os `searchParams` a partir de uma query string.
 *
 * Existe para a Server Action de exportação enxergar a URL do mesmo jeito que a
 * página enxerga, chave repetida incluída: `?tipo=a&tipo=b` chega na página como
 * array (e cai fora na validação), e aqui também precisa virar array, senão a
 * planilha aceitaria um filtro que a lista descarta.
 */
export function parametrosDaQueryString(query: string): ParametrosUrl {
  const params: ParametrosUrl = {};
  for (const [chave, valor] of new URLSearchParams(query)) {
    const atual = params[chave];
    if (atual === undefined) {
      params[chave] = valor;
    } else if (typeof atual === "string") {
      params[chave] = [atual, valor];
    } else {
      atual.push(valor);
    }
  }
  return params;
}

/** Lê, valida e traduz a URL da listagem de lançamentos. */
export function lerFiltrosLancamentos(
  params: ParametrosUrl,
): LeituraFiltrosLancamentos {
  const tipoDaUrl = parametroValido(params.tipo, TIPOS_VALIDOS);
  const statusEscolhido = parametroValido(params.status, STATUS_VALIDOS);
  /**
   * "A pagar" no seletor significa A SITUAÇÃO DO DINHEIRO, não o status exato do
   * documento.
   *
   * Medido em 15/08/2026: 86 lançamentos têm status `a_pagar` (R$ 1,90 mi) e 107
   * têm status `aprovado` — TODOS com saldo em aberto, somando R$ 9,84 mi.
   * `.eq("status","a_pagar")` trazia 16% da dívida, e quem procurava o que a
   * empresa deve ia embora achando que tinha visto tudo. Os outros status
   * continuam sendo igualdade exata: "Aprovado" é a etapa, e ela existe.
   */
  const comSaldoAberto = statusEscolhido === "a_pagar" ? true : undefined;
  const status = comSaldoAberto ? undefined : statusEscolhido;
  const revisao = parametroValido(params.revisao, FILTROS_REVISAO);
  const atraso = parametroValido(params.atraso, FILTROS_ATRASO);
  const origens = lerCatalogoDaUrl(params.origem, ORIGENS_LANCAMENTO);
  const busca = typeof params.busca === "string" ? params.busca : "";
  const mes = typeof params.mes === "string" ? params.mes : "";
  const mesCompetencia = mesParaCompetencia(mes);
  // Múltipla escolha, no mesmo formato do relatório de custo (`listas-na-url.ts`):
  // ids por vírgula ou chave repetida, dedup, teto de 50. Um id só continua
  // valendo, então todo link antigo desta tela continua abrindo o mesmo conjunto.
  const fornecedorIds = lerUuidsDaUrl(params.fornecedor);
  const categoriaIds = lerUuidsDaUrl(params.categoria);
  // "Sem categoria" é escolha do filtro, como o "sem forma" abaixo: é quem falta
  // classificar, e `in` nunca casa nulo.
  const semCategoria = params.sem_categoria === "1" ? true : undefined;
  const centroCustoIds = lerUuidsDaUrl(params.centro);
  // O "sem etapa" do filtro de centro: cada id vale só pelo rateio gravado
  // nele, sem as etapas. Ver `centrosDaListagem` em `_shared/centro-custo`.
  const centroSemEtapaIds = lerUuidsDaUrl(params.centro_raiz);
  const formaPagamentoIds = lerUuidsDaUrl(params.forma);
  // "Sem forma informada" é escolha, não resto: são 880 lançamentos a pagar
  // (R$ 13,4 mi em 20/08/2026), e o relatório de custo sabe marcá-los.
  const semForma = params.sem_forma === "1" ? true : undefined;
  /**
   * Status LITERAIS, e num parâmetro separado do `status` de cima.
   *
   * O `status` desta tela significa a situação do dinheiro ("A pagar" inclui
   * `aprovado` com saldo em aberto), e o relatório de custo filtra pelo status
   * exato da coluna. Reusar a mesma chave para os dois sentidos faria o clique no
   * relatório abrir um conjunto diferente do que a célula somou.
   */
  const statusIn = lerCatalogoDaUrl(params.status_in, STATUS_VALIDOS);
  const contaBancariaIds = lerUuidsDaUrl(params.conta);
  // Uma conta só ainda é o `contaBancariaId` de sempre: o recorte da posição
  // bancária e o saldo inicial do drill são de UMA conta.
  const contaBancariaId =
    contaBancariaIds.length === 1 ? contaBancariaIds[0] : undefined;
  const valor = faixaValor(params.valor_de, params.valor_ate);
  const vencimento = periodo(params.venc_de, params.venc_ate);
  const compra = periodo(params.compra_de, params.compra_ate);
  const criado = periodo(params.criado_de, params.criado_ate);
  // Faixa de mês de REFERÊNCIA. O `mes` acima é um mês exato; esta é a janela, e
  // ela existe porque o relatório de centro de custo passou a somar período
  // ("acumulado da obra no ano") e o clique precisa de um destino equivalente.
  /**
   * A janela de MÊS DE REFERÊNCIA, que desde 30/08/2026 é o que o filtro da barra
   * escreve (o Tiago pediu intervalo em vez de um mês só).
   *
   * O `mes=2026-08` de antes continua sendo lido: todo link salvo, favorito ou
   * colado num WhatsApp abre o mesmo conjunto de linhas. Quando ele vem sozinho,
   * vira uma janela de um mês só — que é exatamente o que ele significava.
   */
  const competenciaDaUrl = periodo(params.comp_de, params.comp_ate);
  // `periodo()` devolve `undefined` na ponta ausente, não string vazia: comparar
  // com "" deixaria o link antigo sem janela nenhuma, e o filtro de mês pararia
  // de filtrar em silêncio.
  const competencia =
    competenciaDaUrl.de === undefined &&
    competenciaDaUrl.ate === undefined &&
    mesCompetencia !== ""
      ? { de: mesCompetencia, ate: mesCompetencia }
      : competenciaDaUrl;
  /**
   * Lista de MESES de referência exatos (yyyy-MM-01).
   *
   * Irmã do `comp_de`/`comp_ate`, e existe porque o relatório de custo x receita
   * deixa escolher meses NÃO contíguos ("jan, mar e jul"). Uma faixa não expressa
   * isso: o clique abriria fevereiro junto, e a lista traria linha que a célula
   * clicada não somou.
   */
  const competenciaIn = lerListaDaUrl(
    params.comp_in,
    (item) => DATA_ISO.test(item),
    MAX_ITENS_FILTRO,
  );
  // Só o literal "1" liga: qualquer outro texto é URL mal montada, e ligar um
  // filtro por engano some com linha da lista sem dizer por quê.
  const semCancelado = params.sem_cancelado === "1" ? true : undefined;
  // Irmão do sem_cancelado, e existe pelo mesmo motivo: o relatório de custo pode
  // estar somando sem previsto, e o clique tem que abrir a MESMA fatia. Dois
  // excludes explícitos em vez de um `status` multivalorado, porque o App Router
  // entrega chave repetida como array e o contrato inteiro recusa array.
  const semPrevisto = params.sem_previsto === "1" ? true : undefined;
  // O "entra no resultado?" dos relatórios (D4, 03/10/2026), medido pela
  // categoria do RATEIO caindo na do lançamento: os drills de custo mandam os
  // dois `sem_*`, e o DRE manda a natureza do bloco clicado. Natureza fora do
  // catálogo é descartada, como em todo filtro de catálogo desta tela; se só
  // vier valor inválido, a lista abre sem corte de natureza.
  const naturezas = lerCatalogoDaUrl(params.natureza, NATUREZAS_CATEGORIA);
  const semMovimentacao = params.sem_movimentacao === "1" ? true : undefined;
  const semInvestimento = params.sem_investimento === "1" ? true : undefined;
  const recorte = lerRecorte(params.recorte);

  /**
   * O TIPO NUNCA FICA VAZIO nesta tela (regra do Tiago, 21/08/2026): a lista é
   * sempre de "a pagar" ou de "a receber", nunca das duas juntas.
   *
   * Não é preferência de tela: os cartões do topo somam o filtro inteiro, e
   * misturar dinheiro que entra com dinheiro que sai faz "TOTAL NO FILTRO" virar
   * um número que não quer dizer nada. Sem tipo, ele somava os dois sentidos.
   *
   * A precedência tem três degraus, e o do meio é o que evita quebrar o
   * drill-down dos relatórios:
   *
   * 1. O que a URL escolheu. Todos os drills de relatório passam `tipo`
   *    explicitamente (ver `relatorios/drill.ts`) -- menos um.
   * 2. O recorte de AGING, que é justamente esse um: ele carrega o
   *    `tipoLancamento` dentro da própria chave, então o tipo vem de lá em vez de
   *    cair no padrão. Sem este degrau, clicar numa faixa de aging DE A RECEBER
   *    abriria a lista filtrada em "a pagar" e ela viria vazia.
   * 3. O padrão, `a_pagar`, que é a leitura que essa tela tem quase sempre.
   *
   * Os recortes de FLUXO e CONTA PAGA misturam os dois tipos por natureza (medido
   * em 21/08/2026: 3 de 204 no fluxo e 133 de 4.854 na conta paga são a receber),
   * e por isso os drills deles mandam o `tipo` na URL -- degrau 1 -- em vez de
   * depender daqui.
   */
  const tipo: TipoLancamento =
    tipoDaUrl ??
    (recorte?.tipo === "aging" ? recorte.tipoLancamento : undefined) ??
    TIPO_PADRAO;
  // Ordenação escolhida no cabeçalho da tabela. Mora na URL como os filtros, por
  // dois motivos: o link compartilhado abre com a MESMA ordem que a pessoa viu, e
  // a exportação para Excel lê estes mesmos filtros, então a planilha sai na
  // ordem da tela em vez de numa ordem própria.
  const { ordem, direcao } = lerOrdenacao(params.ordem, params.direcao);

  const paginaParam = Number(params.pagina);
  const pagina =
    Number.isInteger(paginaParam) && paginaParam > 0 ? paginaParam - 1 : 0;
  const tamanhoParam = Number(params.tamanho);
  const tamanho =
    Number.isInteger(tamanhoParam) && tamanhoParam > 0
      ? tamanhoParam
      : TAMANHO_PADRAO;

  return {
    pagina,
    tamanho,
    filtros: {
      tipo,
      status,
      busca,
      /**
       * NÃO vai mais para a consulta: quem filtra competência é a janela
       * (`competenciaDe`/`Ate`), e o `mes` da URL já foi traduzido para ela lá em
       * cima. Mandar os dois faria um `eq` e um `between` sobre a mesma coluna,
       * e o `eq` venceria — a janela de quatro meses traria um mês só.
       */
      mesCompetencia: undefined,
      fornecedorIds,
      categoriaIds,
      semCategoria,
      centroCustoIds,
      centroSemEtapaIds,
      contaBancariaId,
      contaBancariaIds: contaBancariaIds.length ? contaBancariaIds : undefined,
      formaPagamentoIds,
      semForma,
      statusIn,
      origens: origens.length ? origens : undefined,
      valorDe: valor.de,
      valorAte: valor.ate,
      vencimentoDe: vencimento.de,
      vencimentoAte: vencimento.ate,
      compraDe: compra.de,
      compraAte: compra.ate,
      criadoDe: criado.de,
      criadoAte: criado.ate,
      competenciaDe: competencia.de,
      competenciaIn,
      competenciaAte: competencia.ate,
      revisao,
      atraso,
      comSaldoAberto,
      semCancelado,
      semPrevisto,
      naturezas,
      semMovimentacao,
      semInvestimento,
      recorte,
      ordem,
      direcao,
    },
    valores: {
      busca,
      // Nunca vazio: a barra de filtros mostra sempre "A pagar" ou "A receber".
      tipo,
      // A barra mostra a escolha da pessoa, e não o que foi para o banco.
      status: statusEscolhido ?? "",
      // O filtro da barra virou intervalo; `mes` fica só para quem ainda chega
      // por link antigo, e a barra mostra a janela.
      mes: mesCompetencia === "" ? "" : mes,
      competenciaDe: competencia.de ?? "",
      competenciaAte: competencia.ate ?? "",
      revisao: revisao ?? "",
      atraso: atraso ?? "",
      origem: [...origens],
      fornecedores: fornecedorIds,
      categorias: categoriaIds,
      semCategoria: semCategoria ? "1" : "",
      centros: centroCustoIds,
      centrosSemEtapa: centroSemEtapaIds,
      formas: formaPagamentoIds,
      semForma: semForma ? "1" : "",
      statusIn,
      conta: contaBancariaIds,
      valorDe: texto(valor.de),
      valorAte: texto(valor.ate),
      vencDe: texto(vencimento.de),
      vencAte: texto(vencimento.ate),
      compraDe: texto(compra.de),
      compraAte: texto(compra.ate),
      criadoDe: texto(criado.de),
      criadoAte: texto(criado.ate),
      compIn: competenciaIn,
      compDe: texto(competencia.de),
      compAte: texto(competencia.ate),
      semCancelado: semCancelado ? "1" : "",
      semPrevisto: semPrevisto ? "1" : "",
      naturezas,
      semMovimentacao: semMovimentacao ? "1" : "",
      semInvestimento: semInvestimento ? "1" : "",
      // Só o recorte que PASSOU na validação volta para a tela: recorte inválido
      // aparecendo na barra diria que a lista está recortada quando ela não está.
      recorte: recorte ? (params.recorte as string) : "",
      // Sempre preenchidos, com o padrão quando a URL não escolheu: a tabela
      // precisa saber qual coluna marcar como ordenada.
      ordem,
      direcao,
    },
  };
}
