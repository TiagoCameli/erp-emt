import "server-only";

import { createClient } from "@/lib/supabase/server";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import {
  facetasNoServidor,
  type FacetasPresentes,
  selecaoMulti,
} from "@/modules/_shared/filtros-facetados";
import type { JornadaHoras } from "@/modules/cadastros/jornadas/formato";
import {
  STATUS_PONTO,
  type StatusPonto,
  type TipoApontamento,
} from "@/modules/rh/_shared/formato";
import type { ColaboradorOpcao } from "@/modules/rh/_shared/queries";
import { lerListaDaUrl, lerUuidsDaUrl } from "@/modules/financeiro/_shared/listas-na-url";

/** Tamanho padrão de página da listagem de pontos. */
export const TAMANHO_PADRAO = 25;

/** Linha da listagem de pontos do dia. */
export interface PontoLista {
  id: string;
  obraNome: string;
  obraLote: string | null;
  data: string;
  status: StatusPonto;
  /** Nome do encarregado do dia, ou null quando o ponto não tem um. */
  encarregadoNome: string | null;
  qtdColaboradores: number;
  totalHoras: number;
}

/** Página da listagem: itens da página + total geral (count exact). */
export interface PontosPagina {
  itens: PontoLista[];
  total: number;
}

/** Apontamento de um colaborador no dia, com o nome resolvido via join. */
export interface PontoApontamento {
  id: string;
  colaboradorId: string;
  colaboradorNome: string;
  /** Nome da função, vindo do join com `funcoes` (Bloco 3, Task 3). */
  colaboradorFuncao: string | null;
  horasNormais: number;
  horasExtras: number;
  tipo: TipoApontamento;
  observacao: string | null;
}

/** Ponto completo para a tela de detalhe. */
export interface PontoDetalhe {
  id: string;
  obraId: string;
  obraNome: string;
  obraLote: string | null;
  data: string;
  status: StatusPonto;
  encarregadoId: string | null;
  encarregadoNome: string | null;
  observacao: string | null;
  aprovadoEm: string | null;
  apontamentos: PontoApontamento[];
  totalHorasNormais: number;
  totalHorasExtras: number;
}

/**
 * Uma linha de horas da jornada, como devolvida pela fn `fn_jornadas_ponto`
 * (numeric no banco → number no PostgREST). O tipo puro do domínio é
 * `JornadaHoras`; a aba de apontamentos não depende do módulo de cadastros.
 */
interface LinhaHorasJornada {
  horas_segunda: number;
  horas_terca: number;
  horas_quarta: number;
  horas_quinta: number;
  horas_sexta: number;
  horas_sabado: number;
  horas_domingo: number;
}

function paraJornadaHoras(linha: LinhaHorasJornada): JornadaHoras {
  return {
    horasSegunda: linha.horas_segunda,
    horasTerca: linha.horas_terca,
    horasQuarta: linha.horas_quarta,
    horasQuinta: linha.horas_quinta,
    horasSexta: linha.horas_sexta,
    horasSabado: linha.horas_sabado,
    horasDomingo: linha.horas_domingo,
  };
}

/** Jornada zerada: fallback de último caso, se nem a "Padrão EMT" existir. */
const JORNADA_ZERADA: JornadaHoras = {
  horasSegunda: 0,
  horasTerca: 0,
  horasQuarta: 0,
  horasQuinta: 0,
  horasSexta: 0,
  horasSabado: 0,
  horasDomingo: 0,
};

/**
 * Colaborador do ponto, com a jornada resolvida (própria ou o fallback) e a
 * cobertura de atestado do dia do ponto (Bloco 5, Task 3).
 */
export interface ColaboradorComJornada extends ColaboradorOpcao {
  jornada: JornadaHoras;
  /** true quando um atestado (rh_ocorrencias) cobre a data do ponto. */
  temAtestado: boolean;
}

/**
 * Colaboradores ativos com a jornada de cada um (split normal/extra do
 * apontamento, Bloco 4, Task 4) e a cobertura de atestado na data do ponto
 * (`temAtestado`, Bloco 5, Task 3). `dataPonto` (yyyy-MM-dd) é a data do
 * próprio ponto — quem chama (a página de detalhe) já a tem via
 * `buscarPonto` (`ponto.data`) e a repassa aqui; é a mesma data usada no form
 * pro split de jornada.
 *
 * A jornada resolvida (própria via `jornada_id`, ou o fallback "Padrão EMT"
 * quando `jornada_id` é null) vem da fn `fn_jornadas_ponto` — uma função
 * SECURITY DEFINER gateada por `rh.apontamentos`, não por `cadastros.jornadas`
 * (que os perfis do ponto, Apontador e RH, não têm). Ler a jornada por embed
 * `jornadas(...)` passava pela RLS de `jornadas`: pra esses perfis voltava
 * null e a jornada resolvia pra zero, jogando 100% do total em horas extras.
 * Ver `20260725120001_fn_jornadas_ponto.sql`. Colaborador ausente do retorno
 * da fn (sem "Padrão EMT" no banco, p.ex.) cai numa jornada zerada: o form não
 * separa normal/extra errado, só deixa de sugerir automaticamente.
 *
 * `temAtestado` vem da fn `fn_atestados_ponto(p_data)` — mesmo padrão
 * SECURITY DEFINER e mesmo motivo: ler `rh_ocorrencias` direto do ponto
 * vazaria RLS-cross (Apontador/RH têm `rh.apontamentos` mas não
 * necessariamente `rh.ocorrencias`; lendo a tabela direto, a RLS
 * (`tem_permissao('rh.ocorrencias','ver')`) devolveria zero linhas pra eles →
 * falso "sem atestado" → a falta seria cobrada indevidamente). Ver
 * `20260727100002_fn_atestados_ponto.sql`. NUNCA ler `rh_ocorrencias` direto
 * neste caminho.
 */
export async function listarColaboradoresComJornada(
  dataPonto: string,
): Promise<ColaboradorComJornada[]> {
  const supabase = await createClient();

  const [
    { data: jornadasRaw, error: erroJornadas },
    { data: atestadosRaw, error: erroAtestados },
  ] = await Promise.all([
    supabase.rpc("fn_jornadas_ponto"),
    supabase.rpc("fn_atestados_ponto", { p_data: dataPonto }),
  ]);

  if (erroJornadas) throw new Error("Não foi possível carregar as jornadas");
  if (erroAtestados) throw new Error("Não foi possível carregar os atestados");

  const jornadaPorColaborador = new Map<string, JornadaHoras>();
  for (const linha of jornadasRaw ?? []) {
    jornadaPorColaborador.set(linha.colaborador_id, paraJornadaHoras(linha));
  }

  const colaboradoresComAtestado = new Set(
    (atestadosRaw ?? []).map((linha) => linha.colaborador_id),
  );

  const { data, error } = await supabase
    .from("colaboradores")
    .select("id, nome, vinculo, funcoes(nome)")
    .eq("ativo", true)
    .order("nome");

  if (error) throw new Error("Não foi possível carregar os colaboradores");

  return (data ?? []).map((colaborador) => ({
    id: colaborador.id,
    nome: colaborador.nome,
    funcao: colaborador.funcoes?.nome ?? null,
    vinculo: colaborador.vinculo,
    jornada: jornadaPorColaborador.get(colaborador.id) ?? JORNADA_ZERADA,
    temAtestado: colaboradoresComAtestado.has(colaborador.id),
  }));
}

export interface ListarPontosParams {
  pagina: number;
  tamanho: number;
  obraId?: string;
  status?: string;
  /** Início do período da data do ponto (yyyy-MM-dd). */
  de?: string;
  /** Fim do período da data do ponto (yyyy-MM-dd). */
  ate?: string;
  encarregadoId?: string;
}

/** Os filtros da listagem, sem a paginação. */
export type FiltrosPontos = Omit<ListarPontosParams, "pagina" | "tamanho">;

/** O pedaço do builder do PostgREST que os filtros dos pontos usam. */
interface ConsultaFiltravelPontos<T> {
  eq: (coluna: string, valor: string) => T;
  in: (coluna: string, valores: readonly string[]) => T;
  gte: (coluna: string, valor: string) => T;
  lte: (coluna: string, valor: string) => T;
}

/**
 * Aplica os filtros na consulta: serve a página e as facetas, que precisam do
 * MESMO recorte. Síncrona: o builder é thenable (ver `aplicarFiltrosPagas`).
 */
export function aplicarFiltrosPontos<T extends ConsultaFiltravelPontos<T>>(
  consultaInicial: T,
  filtros: FiltrosPontos,
): T {
  let consulta = consultaInicial;
  // Obra, status e encarregado aceitam vários valores juntos por vírgula (marcação múltipla).
  if (filtros.obraId) consulta = consulta.in("obra_id", selecaoMulti(filtros.obraId));
  if (filtros.status) consulta = consulta.in("status", selecaoMulti(filtros.status));
  // `data` é DATE no banco: a string yyyy-MM-dd compara direto, sem fuso.
  if (filtros.de) consulta = consulta.gte("data", filtros.de);
  if (filtros.ate) consulta = consulta.lte("data", filtros.ate);
  if (filtros.encarregadoId) {
    consulta = consulta.in("encarregado_id", selecaoMulti(filtros.encarregadoId));
  }
  return consulta;
}

/** Os filtros de seleção da barra. O período restringe, mas não tem lista. */
export type FacetaPontos = "obra" | "status" | "encarregado";

/** Qual parâmetro cada faceta solta quando calcula as próprias opções. */
const PARAMETRO_DA_FACETA_PONTOS: Record<FacetaPontos, keyof FiltrosPontos> = {
  obra: "obraId",
  status: "status",
  encarregado: "encarregadoId",
};

/** Os filtros sem o da faceta: o recorte de onde saem as opções dela. */
export function soltarFacetaPontos(
  filtros: FiltrosPontos,
  faceta: FacetaPontos,
): FiltrosPontos {
  return { ...filtros, [PARAMETRO_DA_FACETA_PONTOS[faceta]]: undefined };
}

interface LinhaFacetaPontos {
  obra_id: string;
  status: string;
  encarregado_id: string | null;
}

/** As facetas dos pontos vistas pela linha (ver `facetasPontos`). */
export function facetasDosPontos(filtros: FiltrosPontos) {
  return {
    obra: { ativo: !!filtros.obraId, chave: (p: LinhaFacetaPontos) => p.obra_id },
    status: { ativo: !!filtros.status, chave: (p: LinhaFacetaPontos) => p.status },
    encarregado: {
      ativo: !!filtros.encarregadoId,
      chave: (p: LinhaFacetaPontos) => p.encarregado_id,
    },
  };
}

/**
 * O que existe na lista filtrada, por filtro de seleção (ver
 * `_shared/filtros-facetados`). A tabela é paginada no banco, então só o
 * servidor sabe quais obras, status e encarregados sobram depois dos outros
 * filtros. Só as colunas das chaves, sem paginação.
 */
export async function facetasPontos(
  filtros: FiltrosPontos,
): Promise<FacetasPresentes<FacetaPontos>> {
  const supabase = await createClient();

  return facetasNoServidor<LinhaFacetaPontos, FacetaPontos>(
    facetasDosPontos(filtros),
    async (exceto) => {
      const recorte =
        exceto === null ? filtros : soltarFacetaPontos(filtros, exceto);
      const { linhas, erro } = await todasAsLinhas((de, ate) =>
        aplicarFiltrosPontos(
          supabase.from("rh_pontos").select("id, obra_id, status, encarregado_id"),
          recorte,
        )
          .order("id")
          .range(de, ate),
      );
      if (erro) throw new Error("Não foi possível carregar os filtros dos pontos");
      return linhas;
    },
  );
}

/**
 * Lista os pontos com paginação server-side (range + count exact), nome da obra
 * e do encarregado resolvidos via join. Para cada ponto da página, agrega a
 * contagem de colaboradores e o total de horas (normais + extras) a partir dos
 * apontamentos.
 *
 * Todos os filtros (obra, status, período da data, encarregado) vão para o
 * banco: com paginação server-side, filtrar só a página carregada mostraria
 * "3 resultados" quando existem trezentos.
 */
export async function listarPontos(
  params: ListarPontosParams,
): Promise<PontosPagina> {
  const supabase = await createClient();

  const pagina = Math.max(0, params.pagina);
  const tamanho = Math.max(1, params.tamanho);
  const de = pagina * tamanho;
  const ate = de + tamanho - 1;

  let consulta = supabase
    .from("rh_pontos")
    .select(
      `id, data, status, obras(nome, lote),
       colaboradores!rh_pontos_encarregado_id_fkey(nome)`,
      { count: "exact" },
    )
    .order("data", { ascending: false })
    .order("created_at", { ascending: false })
    .range(de, ate);

  consulta = aplicarFiltrosPontos(consulta, params);

  const { data, error, count } = await consulta;

  if (error) throw new Error("Não foi possível carregar os pontos");

  const linhas = data ?? [];
  const ids = linhas.map((linha) => linha.id);

  // Apontamentos das linhas da página, para agregar qtd. de colaboradores e horas.
  const agregadoPorPonto = new Map<
    string,
    { qtdColaboradores: number; totalHoras: number }
  >();

  if (ids.length > 0) {
    const { data: apontamentos } = await supabase
      .from("rh_apontamentos")
      .select("ponto_id, horas_normais, horas_extras")
      .in("ponto_id", ids);

    for (const apontamento of apontamentos ?? []) {
      const atual = agregadoPorPonto.get(apontamento.ponto_id) ?? {
        qtdColaboradores: 0,
        totalHoras: 0,
      };
      atual.qtdColaboradores += 1;
      atual.totalHoras += apontamento.horas_normais + apontamento.horas_extras;
      agregadoPorPonto.set(apontamento.ponto_id, atual);
    }
  }

  const itens: PontoLista[] = linhas.map((ponto) => {
    const agregado = agregadoPorPonto.get(ponto.id) ?? {
      qtdColaboradores: 0,
      totalHoras: 0,
    };
    return {
      id: ponto.id,
      obraNome: ponto.obras?.nome ?? "-",
      obraLote: ponto.obras?.lote ?? null,
      data: ponto.data,
      status: statusPonto(ponto.status),
      encarregadoNome: ponto.colaboradores?.nome ?? null,
      qtdColaboradores: agregado.qtdColaboradores,
      totalHoras: agregado.totalHoras,
    };
  });

  return { itens, total: count ?? 0 };
}

/**
 * Ponto completo para o detalhe: cabeçalho com obra e encarregado, mais a lista
 * de apontamentos com nome e função do colaborador. O embed do encarregado usa
 * o alias do FK (rh_pontos_encarregado_id_fkey). Retorna null se não achar.
 */
export async function buscarPonto(id: string): Promise<PontoDetalhe | null> {
  const supabase = await createClient();

  const { data: ponto, error } = await supabase
    .from("rh_pontos")
    .select(
      `id, obra_id, data, status, encarregado_id, observacao, aprovado_em,
       obras(nome, lote),
       colaboradores!rh_pontos_encarregado_id_fkey(nome)`,
    )
    .eq("id", id)
    .maybeSingle();

  if (error || !ponto) return null;

  const { data: apontamentosRaw } = await supabase
    .from("rh_apontamentos")
    .select(
      `id, colaborador_id, horas_normais, horas_extras, tipo, observacao,
       colaboradores(nome, funcoes(nome))`,
    )
    .eq("ponto_id", id)
    .order("created_at", { ascending: true });

  const apontamentos: PontoApontamento[] = (apontamentosRaw ?? []).map(
    (linha) => ({
      id: linha.id,
      colaboradorId: linha.colaborador_id,
      colaboradorNome: linha.colaboradores?.nome ?? "-",
      colaboradorFuncao: linha.colaboradores?.funcoes?.nome ?? null,
      horasNormais: linha.horas_normais,
      horasExtras: linha.horas_extras,
      tipo: tipoApontamento(linha.tipo),
      observacao: linha.observacao,
    }),
  );

  const totalHorasNormais = apontamentos.reduce(
    (soma, linha) => soma + linha.horasNormais,
    0,
  );
  const totalHorasExtras = apontamentos.reduce(
    (soma, linha) => soma + linha.horasExtras,
    0,
  );

  return {
    id: ponto.id,
    obraId: ponto.obra_id,
    obraNome: ponto.obras?.nome ?? "-",
    obraLote: ponto.obras?.lote ?? null,
    data: ponto.data,
    status: statusPonto(ponto.status),
    encarregadoId: ponto.encarregado_id,
    encarregadoNome: ponto.colaboradores?.nome ?? null,
    observacao: ponto.observacao,
    aprovadoEm: ponto.aprovado_em,
    apontamentos,
    totalHorasNormais,
    totalHorasExtras,
  };
}

/** Normaliza o status vindo do banco no tipo do app (default aberto). */
function statusPonto(valor: string): StatusPonto {
  return valor in STATUS_PONTO ? (valor as StatusPonto) : "aberto";
}

/** Normaliza o tipo de apontamento vindo do banco (default normal). */
function tipoApontamento(valor: string): TipoApontamento {
  const tipos: readonly TipoApontamento[] = [
    "normal",
    "falta",
    "atestado",
    "folga",
  ];
  return tipos.includes(valor as TipoApontamento)
    ? (valor as TipoApontamento)
    : "normal";
}

/** Lê um uuid de filtro da query string (ignora valores inválidos). */
/** Vários ids na URL (`?obra=a,b`), válidos e juntos por vírgula; nenhum = undefined. */
export function uuidsParam(valor: string | string[] | undefined): string | undefined {
  return lerUuidsDaUrl(valor).join(",") || undefined;
}

/** Vários status na URL, os do catálogo, juntos por vírgula; nenhum = undefined. */
export function statusListaParam(valor: string | string[] | undefined): string | undefined {
  return lerListaDaUrl(valor, (item) => item in STATUS_PONTO).join(",") || undefined;
}

export function uuidParam(
  valor: string | string[] | undefined,
): string | undefined {
  if (typeof valor !== "string") return undefined;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    valor,
  )
    ? valor
    : undefined;
}

/**
 * Lê uma data yyyy-MM-dd da query string (ignora qualquer outra coisa). Data
 * inválida nunca vai para o filtro do PostgREST.
 */
export function dataParam(
  valor: string | string[] | undefined,
): string | undefined {
  if (typeof valor !== "string") return undefined;
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : undefined;
}

/** Lê um status de ponto válido da query string (ignora fora do enum). */
export function statusParam(
  valor: string | string[] | undefined,
): StatusPonto | undefined {
  if (typeof valor !== "string") return undefined;
  return valor in STATUS_PONTO ? (valor as StatusPonto) : undefined;
}
