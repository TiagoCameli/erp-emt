import { aplicarBusca } from "@/lib/busca";
import { lerCatalogoDaUrl, UUID, lerListaDaUrl } from "@/modules/financeiro/_shared/listas-na-url";
import {
  STATUS_OS,
  TIPOS_OS,
  type StatusOs,
  type TipoOs,
} from "@/modules/manutencao/_shared/rotulos";
import { selecaoMulti } from "@/modules/_shared/filtros-facetados";

/**
 * Filtros do caderno de serviços: como saem da URL e como entram na consulta.
 *
 * Módulo puro de propósito: a página (servidor) lê daqui, a tabela (navegador)
 * usa as mesmas chaves, e a consulta da LISTA e a do TOTAL do período passam pelo
 * mesmo `aplicarFiltrosServicos`. Duas cópias do filtro divergiriam no primeiro
 * detalhe, e o total do rodapé passaria a somar outro conjunto que a lista.
 */

/** Chaves da URL. */
export const CHAVES_FILTRO_SERVICOS = {
  status: "status",
  equipamento: "equipamento",
  tipo: "tipo",
  conclusaoDe: "conclusaoDe",
  conclusaoAte: "conclusaoAte",
  busca: "busca",
  pagina: "pagina",
  tamanho: "tamanho",
} as const;

export interface FiltrosServicos {
  /** Página base 0 (na URL é base 1). */
  pagina: number;
  tamanho: number;
  /** Vazio = todos os status (as excluídas nunca entram). */
  status: StatusOs[];
  /** Equipamentos marcados, juntos por vírgula (marcação múltipla). */
  equipamentoId?: string;
  /** Tipos marcados, juntos por vírgula. */
  tipo?: string;
  /** Período de conclusão, yyyy-mm-dd (coluna `date`, sem conversão de fuso). */
  conclusaoDe?: string;
  conclusaoAte?: string;
  busca?: string;
}

export const TAMANHO_PADRAO_SERVICOS = 25;
/** Teto da página: ninguém lê mais que isso, e protege a consulta de URL maliciosa. */
export const TAMANHO_MAXIMO_SERVICOS = 200;

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

type Parametros = Record<string, string | string[] | undefined>;

function texto(valor: string | string[] | undefined): string | undefined {
  return typeof valor === "string" ? valor : undefined;
}

function data(valor: string | string[] | undefined): string | undefined {
  const bruto = texto(valor);
  if (!bruto || !DATA_ISO.test(bruto)) return undefined;
  const [ano, mes, dia] = bruto.split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  // "2026-02-31" passa na regex e não é data: o Date rola para março.
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    return undefined;
  }
  return bruto;
}

/** Lê e valida. Parâmetro inválido é ignorado, nunca vai para o banco. */
export function lerFiltrosServicos(params: Parametros): FiltrosServicos {
  const paginaParam = Number(texto(params.pagina));
  const pagina = Number.isInteger(paginaParam) && paginaParam > 0 ? paginaParam - 1 : 0;

  const tamanhoParam = Number(texto(params.tamanho));
  const tamanho =
    Number.isInteger(tamanhoParam) && tamanhoParam > 0
      ? Math.min(tamanhoParam, TAMANHO_MAXIMO_SERVICOS)
      : TAMANHO_PADRAO_SERVICOS;

  const busca = texto(params.busca)?.trim() ?? "";

  let conclusaoDe = data(params.conclusaoDe);
  let conclusaoAte = data(params.conclusaoAte);
  // Período invertido é trocado de lado, senão a lista vem vazia sem explicação.
  if (conclusaoDe && conclusaoAte && conclusaoDe > conclusaoAte) {
    [conclusaoDe, conclusaoAte] = [conclusaoAte, conclusaoDe];
  }

  return {
    pagina,
    tamanho,
    status: lerCatalogoDaUrl(params.status, STATUS_OS),
    equipamentoId: lerListaDaUrl(params.equipamento, (id) => UUID.test(id)).join(",") || undefined,
    tipo: lerCatalogoDaUrl(params.tipo, TIPOS_OS).join(",") || undefined,
    conclusaoDe,
    conclusaoAte,
    busca: busca === "" ? undefined : busca,
  };
}

/** O pedaço do builder do PostgREST que o filtro usa (mesmo padrão de Pagamentos). */
export interface ConsultaFiltravelOs<T> {
  eq: (coluna: string, valor: string) => T;
  gte: (coluna: string, valor: string) => T;
  lte: (coluna: string, valor: string) => T;
  in: (coluna: string, valores: readonly string[]) => T;
  like: (coluna: string, padrao: string) => T;
}

/**
 * Aplica os filtros na consulta. SÍNCRONA: o builder é thenable, e uma função
 * async o dispararia no return em vez de devolvê-lo.
 */
export function aplicarFiltrosServicos<T extends ConsultaFiltravelOs<T>>(
  consultaInicial: T,
  filtros: Omit<FiltrosServicos, "pagina" | "tamanho">,
): T {
  let consulta = consultaInicial;
  if (filtros.status.length > 0) consulta = consulta.in("status", filtros.status);
  if (filtros.equipamentoId) consulta = consulta.in("equipamento_id", selecaoMulti(filtros.equipamentoId));
  if (filtros.tipo) consulta = consulta.in("tipo", selecaoMulti(filtros.tipo));
  if (filtros.conclusaoDe) consulta = consulta.gte("data_conclusao", filtros.conclusaoDe);
  if (filtros.conclusaoAte) consulta = consulta.lte("data_conclusao", filtros.conclusaoAte);
  // Busca universal (src/lib/busca.ts): número, defeito, causa, equipamento
  // (código, placa, marca), centro, peças, custo e datas, pela coluna computada
  // `busca(ordens_servico)`.
  consulta = aplicarBusca(consulta, filtros.busca);
  return consulta;
}

/** Os filtros de seleção da barra, na chave que a tabela usa nas facetas. */
export type FacetaServicos = "status" | "equipamento" | "tipo";

/**
 * Os filtros sem o da faceta: é com eles que o servidor descobre o que aquela
 * faceta pode oferecer (ver `_shared/filtros-facetados`). Período e busca nunca
 * saem: restringem as outras, mas não têm lista.
 */
export function soltarFacetaServicos(
  filtros: Omit<FiltrosServicos, "pagina" | "tamanho">,
  faceta: FacetaServicos,
): Omit<FiltrosServicos, "pagina" | "tamanho"> {
  if (faceta === "status") return { ...filtros, status: [] };
  if (faceta === "equipamento") return { ...filtros, equipamentoId: undefined };
  return { ...filtros, tipo: undefined };
}
