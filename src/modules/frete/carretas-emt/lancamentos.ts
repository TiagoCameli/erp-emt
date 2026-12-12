/**
 * O detalhe linha a linha do relatório das Carretas EMT: cada gasto do Financeiro, cada parcela de
 * financiamento (na fração da carreta) e cada abastecimento do tanque que a aba soma. Vem da RPC
 * `fn_frete_carretas_emt_lancamentos` (migration 20261212160000), com as mesmas regras do agregado.
 *
 * Pedido do Tiago (12/12/2026): ver os pagamentos que estão entrando no relatório, para conferir
 * se uma compra entrou ou não.
 */

import { paraNumeroDoBanco } from "@/modules/manutencao/servicos/formato";
import { CHAVE_FROTA, grupoDaCategoria, normalizarPlaca, ROTULO_GRUPO, type GrupoGasto } from "@/modules/frete/carretas-emt/calculo";

export const ORIGENS_LANCAMENTO = ["gasto", "parcela", "diesel"] as const;
export type OrigemLancamento = (typeof ORIGENS_LANCAMENTO)[number];

export const ROTULO_ORIGEM: Record<OrigemLancamento, string> = {
  gasto: "Gasto do Financeiro",
  parcela: "Parcela de financiamento",
  diesel: "Diesel do tanque",
};

export interface LancamentoCarreta {
  origem: OrigemLancamento;
  /** Única por linha: id do rateio, da parcela + centro, ou da saída de combustível. */
  chave: string;
  /** Id do lançamento no Financeiro; null no diesel. */
  lancamentoId: string | null;
  numero: string;
  centroId: string;
  /** Placa da carreta, ou CHAVE_FROTA para o rateio da raiz. */
  placa: string;
  /** yyyy-MM em que a linha conta no relatório. */
  mes: string;
  /** yyyy-MM-dd: compra (gasto), vencimento (parcela) ou abastecimento (diesel). */
  data: string;
  fornecedor: string;
  descricao: string;
  categoria: string;
  /** Onde a linha soma no relatório: grupo do gasto, financiamento ou diesel. */
  grupo: string;
  status: string;
  pago: boolean | null;
  valor: number;
  litros: number | null;
}

type Linha = Record<string, unknown>;
const texto = (v: unknown) => (typeof v === "string" ? v : "");

function rotuloDoGrupo(origem: OrigemLancamento, categoria: string): string {
  if (origem === "diesel") return "Diesel do tanque";
  if (origem === "parcela") return "Financiamento";
  const grupo: GrupoGasto = grupoDaCategoria(categoria);
  return ROTULO_GRUPO[grupo];
}

/** Converte as linhas da RPC (números em texto). Linha de origem desconhecida sai. */
export function paraLancamentosCarretas(bruto: unknown): LancamentoCarreta[] | null {
  if (!Array.isArray(bruto)) return null;
  return bruto.flatMap((item): LancamentoCarreta[] => {
    if (typeof item !== "object" || item === null) return [];
    const l = item as Linha;
    const origem = texto(l.origem) as OrigemLancamento;
    if (!ORIGENS_LANCAMENTO.includes(origem)) return [];
    const categoria = texto(l.categoria) || "Sem categoria";
    const placa = texto(l.placa);
    return [
      {
        origem,
        chave: `${origem}-${texto(l.chave)}`,
        lancamentoId: texto(l.lancamento_id) || null,
        numero: texto(l.numero),
        centroId: texto(l.centro_id),
        placa: placa ? normalizarPlaca(placa) : CHAVE_FROTA,
        mes: texto(l.mes),
        data: texto(l.data),
        fornecedor: texto(l.fornecedor),
        descricao: texto(l.descricao),
        categoria,
        grupo: rotuloDoGrupo(origem, categoria),
        status: texto(l.status),
        pago: typeof l.pago === "boolean" ? l.pago : null,
        valor: paraNumeroDoBanco(typeof l.valor === "number" || typeof l.valor === "string" ? l.valor : null),
        litros: l.litros === null || l.litros === undefined ? null : paraNumeroDoBanco(l.litros as string | number),
      },
    ];
  });
}

export interface FiltroLancamentos {
  /** yyyy-MM, inclusive. */
  de: string;
  ate: string;
  /** Placa escolhida; vazio = todas (a frota entra junto). */
  placa: string;
}

/**
 * As linhas no recorte da aba, mais recentes primeiro. Igual ao painel: com uma placa escolhida,
 * o gasto da frota (raiz, sem placa) sai; tipo de frete e rota não recortam (o gasto é da carreta
 * inteira).
 */
export function lancamentosNoRecorte(linhas: LancamentoCarreta[], filtro: FiltroLancamentos): LancamentoCarreta[] {
  const escolhida = filtro.placa ? normalizarPlaca(filtro.placa) : "";
  return linhas
    .filter((l) => l.mes >= filtro.de && l.mes <= filtro.ate && (!escolhida || l.placa === escolhida))
    .sort((a, b) => (a.data === b.data ? a.chave.localeCompare(b.chave) : a.data < b.data ? 1 : -1));
}

/** Total em reais por origem, somado em centavos. */
export function totaisPorOrigem(linhas: LancamentoCarreta[]): Record<OrigemLancamento, number> {
  const centavos: Record<OrigemLancamento, number> = { gasto: 0, parcela: 0, diesel: 0 };
  for (const l of linhas) centavos[l.origem] += Math.round(l.valor * 100);
  return { gasto: centavos.gasto / 100, parcela: centavos.parcela / 100, diesel: centavos.diesel / 100 };
}
