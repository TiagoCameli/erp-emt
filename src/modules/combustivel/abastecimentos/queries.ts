import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  classeConsumoDe,
  type ClasseConsumo,
  type UltimasLeituras,
} from "@/modules/combustivel/_shared/leituras";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import { contarAnexosPorDocumento } from "@/modules/_shared/anexos/queries";
import {
  relogioRioBranco,
  type MovimentosFifoTanque,
} from "@/modules/combustivel/_shared/fifo-ts";
import type { Canal, OrigemSaida, TipoConsumidor, TipoMovimento } from "@/modules/combustivel/_shared/rotulos";
import {
  aplicarFiltrosAbastecimentos,
  CHAVE_DA_FACETA_ABASTECIMENTO,
  FACETAS_ABASTECIMENTOS,
  facetaAtiva,
  filtrosSemFaceta,
  ORDENS_SAIDA,
  type ContextoFiltro,
  type FacetaAbastecimentos,
  type FiltrosAbastecimentos,
  type LinhaFacetaAbastecimentos,
  type VisaoSaida,
} from "@/modules/combustivel/abastecimentos/filtros";
import {
  facetasNoServidor,
  type FacetaServidor,
  type FacetasPresentes,
} from "@/modules/_shared/filtros-facetados";
import { ehEquipamentoSentinela } from "@/modules/combustivel/anomalias/base";
import { combustivelPorTanque } from "@/modules/combustivel/abastecimentos/formulario";
import type { AlocacaoOriginal } from "@/modules/combustivel/abastecimentos/schemas";
import { rotuloTanque } from "@/modules/combustivel/entradas/queries";
import {
  paraNumeroDoBanco,
  paraNumeroOuNulo,
  rotuloEquipamento,
  somarValoresOperacionais,
} from "@/modules/manutencao/servicos/formato";

type Fornecedor = { razao_social: string; nome_fantasia: string | null } | null;

function nomeFornecedor(f: Fornecedor): string {
  if (!f) return "";
  return f.nome_fantasia?.trim() || f.razao_social;
}

/** Quem consumiu: o equipamento, ou a transportadora com a placa da carreta. */
export function rotuloConsumidor(linha: {
  tipo_consumidor: string;
  placa: string | null;
  equipamentos: { codigo: string | null; descricao: string; placa: string | null } | null;
  fornecedores: Fornecedor;
}): string {
  if (linha.tipo_consumidor === "carreta_transportadora") {
    const transportadora = nomeFornecedor(linha.fornecedores);
    const placa = linha.placa?.trim();
    return placa ? `${transportadora} (${placa})` : transportadora;
  }
  return linha.equipamentos ? rotuloEquipamento(linha.equipamentos) : "";
}

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------

export interface SaidaLista {
  id: string;
  data: string;
  origem: OrigemSaida;
  tipoConsumidor: TipoConsumidor;
  /** Rótulo de texto do consumidor (confirmações, busca). */
  consumidor: string;
  equipamentoCodigo: string | null;
  equipamentoDescricao: string | null;
  /** O equipamento é o "Outros" (o sentinela de "não sei qual foi" da origem). */
  equipamentoSentinela: boolean;
  transportadoraNome: string | null;
  placa: string | null;
  motorista: string | null;
  /** A obra da alocação de maior percentual (empate: a primeira), como na origem. */
  obraNome: string | null;
  tanqueNome: string | null;
  tanqueExterno: boolean;
  insumoNome: string;
  litros: number;
  precoUnitario: number;
  valorTotal: number;
  canal: Canal;
  observacoes: string | null;
  /** Instante da exclusão (lixeira). Nulo: lançado. */
  excluidoEm: string | null;
  motivoExclusao: string | null;
  /** Quantas fotos e arquivos a saída tem (o clipe da lista). */
  anexos: number;
}

export interface ContagemVisoes {
  todas: number;
  internas: number;
  externas: number;
}

export interface ResultadoListaAbastecimentos {
  itens: SaidaLista[];
  /** Quantos abastecimentos o filtro acha, em todas as páginas. */
  total: number;
  /** Soma de TODOS os do filtro (não só da página). */
  litrosDoFiltro: number;
  valorDoFiltro: number;
  /** As contagens das sub-abas, com o resto do filtro igual. */
  contagens: ContagemVisoes;
}

const SELECT_LISTA =
  "id, data, origem, tipo_consumidor, placa, motorista, litros, preco_unitario, valor_total, canal, observacoes, excluido_em, motivo_exclusao, tanques(nome, apelido, eh_externo), equipamentos(codigo, descricao, placa), fornecedores(razao_social, nome_fantasia), insumos(nome), abastecimento_alocacoes(percentual, centros_custo(nome)), filtro_obra:abastecimento_alocacoes(centro_custo_id)";

/** A obra da origem: a alocação de maior percentual; empate, a primeira. */
export function obraDaAlocacao(
  alocacoes: readonly { percentual: number | string; centros_custo: { nome: string } | null }[] | null,
): string | null {
  let melhor: { nome: string; percentual: number } | null = null;
  for (const a of alocacoes ?? []) {
    const percentual = paraNumeroDoBanco(a.percentual);
    if (!a.centros_custo) continue;
    if (melhor === null || percentual > melhor.percentual) melhor = { nome: a.centros_custo.nome, percentual };
  }
  return melhor?.nome ?? null;
}

/**
 * Página dos abastecimentos (são ~3.100), com o total, as somas e as contagens das
 * sub-abas pelo MESMO filtro. A soma vem de uma segunda consulta só com litros e valor,
 * paginada por `todasAsLinhas` (o PostgREST corta em 1.000 sem avisar). Desempate por id
 * no ORDER BY para a paginação não repetir nem perder linha. Com `excluidos`, as da
 * lixeira (quem pode restaurar; a página decide).
 */
export async function listarAbastecimentos(
  filtros: FiltrosAbastecimentos,
  contexto: ContextoFiltro,
): Promise<ResultadoListaAbastecimentos> {
  const supabase = await createClient();
  const de = filtros.pagina * filtros.tamanho;
  const ate = de + filtros.tamanho - 1;
  const lixeira = filtros.excluidos ? "not.is" : "is";

  const pagina = aplicarFiltrosAbastecimentos(
    supabase.from("combustivel_saidas").select(SELECT_LISTA, { count: "exact" }).filter("excluido_em", lixeira, null),
    filtros,
    contexto,
  )
    .order(ORDENS_SAIDA[filtros.ordem], { ascending: filtros.direcao === "asc" })
    .order("created_at", { ascending: false })
    .order("id")
    .range(de, ate);

  const contar = (visao: VisaoSaida) =>
    aplicarFiltrosAbastecimentos(
      supabase
        .from("combustivel_saidas")
        .select("id, filtro_obra:abastecimento_alocacoes(centro_custo_id)", { count: "exact", head: true })
        .filter("excluido_em", lixeira, null),
      filtros,
      contexto,
      visao,
    );

  const [resultadoPagina, resultadoSoma, todas, internas, externas] = await Promise.all([
    pagina,
    todasAsLinhas((inicio, fim) =>
      aplicarFiltrosAbastecimentos(
        supabase
          .from("combustivel_saidas")
          .select("litros, valor_total, filtro_obra:abastecimento_alocacoes(centro_custo_id)")
          .filter("excluido_em", lixeira, null),
        filtros,
        contexto,
      )
        .order("id")
        .range(inicio, fim),
    ),
    contar("todas"),
    contar("internas"),
    contar("externas"),
  ]);

  if (resultadoPagina.error) throw new Error("Não foi possível carregar os abastecimentos");
  // Soma pela metade é pior que soma nenhuma.
  if (resultadoSoma.erro) throw new Error("Não foi possível somar os abastecimentos");
  if (todas.error || internas.error || externas.error) throw new Error("Não foi possível contar os abastecimentos");

  const linhasPagina = resultadoPagina.data ?? [];
  // Só os da página: o clipe é por linha, e a contagem nunca derruba a lista.
  const anexos = await contarAnexosPorDocumento(
    "combustivel_saida",
    linhasPagina.map((linha) => linha.id),
  );

  const itens: SaidaLista[] = linhasPagina.map((linha) => ({
    id: linha.id,
    data: linha.data,
    origem: linha.origem as OrigemSaida,
    tipoConsumidor: linha.tipo_consumidor as TipoConsumidor,
    consumidor: rotuloConsumidor(linha),
    equipamentoCodigo: linha.equipamentos?.codigo?.trim() || null,
    equipamentoDescricao: linha.equipamentos?.descricao ?? null,
    equipamentoSentinela: linha.equipamentos ? ehEquipamentoSentinela(linha.equipamentos) : false,
    transportadoraNome: linha.fornecedores ? nomeFornecedor(linha.fornecedores) : null,
    placa: linha.placa?.trim() || null,
    motorista: linha.motorista?.trim() || null,
    obraNome: obraDaAlocacao(linha.abastecimento_alocacoes),
    tanqueNome: linha.tanques ? rotuloTanque(linha.tanques) : null,
    tanqueExterno: linha.tanques?.eh_externo ?? false,
    insumoNome: linha.insumos?.nome ?? "",
    litros: paraNumeroDoBanco(linha.litros),
    precoUnitario: paraNumeroDoBanco(linha.preco_unitario),
    valorTotal: paraNumeroDoBanco(linha.valor_total),
    canal: linha.canal as Canal,
    observacoes: linha.observacoes,
    excluidoEm: linha.excluido_em,
    motivoExclusao: linha.motivo_exclusao,
    anexos: anexos[linha.id] ?? 0,
  }));

  return {
    itens,
    total: resultadoPagina.count ?? itens.length,
    litrosDoFiltro: somarValoresOperacionais(resultadoSoma.linhas.map((l) => paraNumeroDoBanco(l.litros))),
    valorDoFiltro: somarValoresOperacionais(resultadoSoma.linhas.map((l) => paraNumeroDoBanco(l.valor_total))),
    contagens: { todas: todas.count ?? 0, internas: internas.count ?? 0, externas: externas.count ?? 0 },
  };
}

/**
 * O que existe na lista filtrada, por filtro de seleção (ver `_shared/filtros-facetados`):
 * a tabela é paginada no banco, então só o servidor sabe quais tanques, placas e operadores
 * sobram depois dos outros filtros. Mesmo `aplicarFiltrosAbastecimentos` e mesma lixeira
 * da lista, sem paginação, só as colunas das chaves (são ~3.100 saídas).
 */
export async function facetasAbastecimentos(
  filtros: FiltrosAbastecimentos,
  contexto: ContextoFiltro,
): Promise<FacetasPresentes<FacetaAbastecimentos>> {
  const supabase = await createClient();
  const lixeira = filtros.excluidos ? "not.is" : "is";
  const facetas = Object.fromEntries(
    FACETAS_ABASTECIMENTOS.map((id) => [
      id,
      { ativo: facetaAtiva(filtros, id), chave: CHAVE_DA_FACETA_ABASTECIMENTO[id] },
    ]),
  ) as Record<FacetaAbastecimentos, FacetaServidor<LinhaFacetaAbastecimentos>>;

  return facetasNoServidor(facetas, async (exceto) => {
    const recorte = exceto === null ? filtros : filtrosSemFaceta(filtros, exceto);
    const { linhas, erro } = await todasAsLinhas((de, ate) =>
      aplicarFiltrosAbastecimentos(
        supabase
          .from("combustivel_saidas")
          .select(
            "id, tanque_id, equipamento_id, transportadora_id, insumo_id, placa, motorista, created_by, origem, canal, filtro_obra:abastecimento_alocacoes(centro_custo_id)",
          )
          .filter("excluido_em", lixeira, null),
        recorte,
        contexto,
      )
        .order("id")
        .range(de, ate),
    );
    if (erro) throw new Error("Não foi possível carregar os filtros dos abastecimentos");
    return linhas;
  });
}

// ---------------------------------------------------------------------------
// Detalhe
// ---------------------------------------------------------------------------

export interface SaidaDetalhe {
  id: string;
  data: string;
  origem: OrigemSaida;
  tipoConsumidor: TipoConsumidor;
  consumidor: string;
  tanqueId: string | null;
  tanqueNome: string | null;
  tanqueExterno: boolean;
  equipamentoId: string | null;
  equipamentoNome: string | null;
  equipamentoControlePor: string | null;
  transportadoraId: string | null;
  transportadoraNome: string | null;
  placa: string | null;
  motorista: string | null;
  insumoId: string;
  insumoNome: string;
  litros: number;
  precoCombustivel: number | null;
  precoProprietario: number | null;
  taxaLitro: number;
  precoUnitario: number;
  precoMedioTanque: number | null;
  valorTotal: number;
  pago: boolean;
  pagoEm: string | null;
  odometroKm: number | null;
  horimetroH: number | null;
  virada: boolean;
  motivoVirada: string | null;
  centroCustoNome: string | null;
  canal: Canal;
  observacoes: string | null;
}

export interface CamadaPeps {
  id: string;
  fonteTipo: "entrada" | "transferencia";
  fonteData: string | null;
  fonteNotaFiscal: string | null;
  litros: number;
  preco: number;
}

export interface MovimentoConta {
  id: string;
  data: string;
  tipo: TipoMovimento;
  transportadoraNome: string;
  valor: number;
  descricao: string | null;
}

export interface AlocacaoDetalhe extends AlocacaoOriginal {
  id: string;
  centroCustoNome: string;
  litros: number;
}

export interface SemSuprimento {
  litrosSolicitados: number;
  litrosSupridos: number;
  litrosSemSuprimento: number;
}

export interface AbastecimentoCompleto {
  saida: SaidaDetalhe;
  camadas: CamadaPeps[];
  movimentos: MovimentoConta[];
  alocacoes: AlocacaoDetalhe[];
  semSuprimento: SemSuprimento | null;
}

function nomeCentro(c: { codigo: string | null; nome: string } | null): string {
  if (!c) return "";
  return [c.codigo, c.nome].filter(Boolean).join(" ");
}

/** O abastecimento com camadas PEPS, conta corrente e alocações. Null se não existe. */
export async function buscarAbastecimento(id: string): Promise<AbastecimentoCompleto | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("combustivel_saidas")
    .select(
      `id, data, origem, tipo_consumidor, tanque_id, equipamento_id, transportadora_id, placa, motorista,
       insumo_id, litros, preco_combustivel, preco_proprietario, taxa_litro, preco_unitario,
       preco_medio_tanque, valor_total, pago, pago_em, odometro_km, horimetro_h, virada, motivo_virada, canal, observacoes,
       tanques(nome, apelido, eh_externo), equipamentos(codigo, descricao, placa, controle_por),
       fornecedores(razao_social, nome_fantasia), insumos(nome), centros_custo(codigo, nome)`,
    )
    .eq("id", id)
    .is("excluido_em", null)
    .maybeSingle();

  if (error) throw new Error("Não foi possível carregar o abastecimento");
  if (!data) return null;

  const [camadas, movimentos, alocacoes, semSuprimento] = await Promise.all([
    supabase
      .from("combustivel_camadas")
      .select("id, fonte_tipo, fonte_id, litros, preco, created_at")
      .eq("saida_id", id)
      .order("created_at")
      .order("id"),
    supabase
      .from("transportadora_movimentos")
      .select("id, data, tipo, valor, descricao, fornecedores(razao_social, nome_fantasia)")
      .eq("origem_tabela", "combustivel_saidas")
      .eq("origem_id", id)
      .order("tipo")
      .order("id"),
    supabase
      .from("abastecimento_alocacoes")
      .select("id, centro_custo_id, percentual, litros, etapa_legado, centros_custo(codigo, nome)")
      .eq("saida_id", id)
      .order("created_at")
      .order("id"),
    supabase
      .from("combustivel_sem_suprimento")
      .select("litros_solicitados, litros_supridos, litros_sem_suprimento")
      .eq("saida_id", id)
      .maybeSingle(),
  ]);

  if (camadas.error || movimentos.error || alocacoes.error || semSuprimento.error) {
    throw new Error("Não foi possível carregar o detalhe do abastecimento");
  }

  // A data e a NF da camada vêm da fonte (entrada ou transferência recebida).
  const idsEntrada = (camadas.data ?? []).filter((c) => c.fonte_tipo === "entrada").map((c) => c.fonte_id);
  const idsTransferencia = (camadas.data ?? []).filter((c) => c.fonte_tipo === "transferencia").map((c) => c.fonte_id);
  const [entradas, transferencias] = await Promise.all([
    idsEntrada.length > 0
      ? supabase.from("combustivel_entradas").select("id, data_hora, nota_fiscal").in("id", idsEntrada)
      : Promise.resolve({ data: [] as { id: string; data_hora: string; nota_fiscal: string | null }[], error: null }),
    idsTransferencia.length > 0
      ? supabase.from("combustivel_transferencias").select("id, data_hora").in("id", idsTransferencia)
      : Promise.resolve({ data: [] as { id: string; data_hora: string }[], error: null }),
  ]);
  const fonte = new Map<string, { data: string; nf: string | null }>();
  for (const e of entradas.data ?? []) fonte.set(e.id, { data: e.data_hora, nf: e.nota_fiscal });
  for (const t of transferencias.data ?? []) fonte.set(t.id, { data: t.data_hora, nf: null });

  const saida: SaidaDetalhe = {
    id: data.id,
    data: data.data,
    origem: data.origem as OrigemSaida,
    tipoConsumidor: data.tipo_consumidor as TipoConsumidor,
    consumidor: rotuloConsumidor(data),
    tanqueId: data.tanque_id,
    tanqueNome: data.tanques ? rotuloTanque(data.tanques) : null,
    tanqueExterno: data.tanques?.eh_externo ?? false,
    equipamentoId: data.equipamento_id,
    equipamentoNome: data.equipamentos ? rotuloEquipamento(data.equipamentos) : null,
    equipamentoControlePor: data.equipamentos?.controle_por ?? null,
    transportadoraId: data.transportadora_id,
    transportadoraNome: data.fornecedores ? nomeFornecedor(data.fornecedores) : null,
    placa: data.placa,
    motorista: data.motorista,
    insumoId: data.insumo_id,
    insumoNome: data.insumos?.nome ?? "",
    litros: paraNumeroDoBanco(data.litros),
    precoCombustivel: paraNumeroOuNulo(data.preco_combustivel),
    precoProprietario: paraNumeroOuNulo(data.preco_proprietario),
    taxaLitro: paraNumeroDoBanco(data.taxa_litro),
    precoUnitario: paraNumeroDoBanco(data.preco_unitario),
    precoMedioTanque: paraNumeroOuNulo(data.preco_medio_tanque),
    valorTotal: paraNumeroDoBanco(data.valor_total),
    pago: data.pago,
    pagoEm: data.pago_em,
    odometroKm: paraNumeroOuNulo(data.odometro_km),
    horimetroH: paraNumeroOuNulo(data.horimetro_h),
    virada: data.virada,
    motivoVirada: data.motivo_virada,
    centroCustoNome: data.centros_custo ? nomeCentro(data.centros_custo) : null,
    canal: data.canal as Canal,
    observacoes: data.observacoes,
  };

  return {
    saida,
    camadas: (camadas.data ?? []).map((c) => ({
      id: c.id,
      fonteTipo: c.fonte_tipo === "transferencia" ? "transferencia" : "entrada",
      fonteData: fonte.get(c.fonte_id)?.data ?? null,
      fonteNotaFiscal: fonte.get(c.fonte_id)?.nf ?? null,
      litros: paraNumeroDoBanco(c.litros),
      preco: paraNumeroDoBanco(c.preco),
    })),
    movimentos: (movimentos.data ?? []).map((m) => ({
      id: m.id,
      data: m.data,
      tipo: m.tipo as TipoMovimento,
      transportadoraNome: nomeFornecedor(m.fornecedores),
      valor: paraNumeroDoBanco(m.valor),
      descricao: m.descricao,
    })),
    alocacoes: (alocacoes.data ?? []).map((a) => ({
      id: a.id,
      centroCustoId: a.centro_custo_id,
      centroCustoNome: nomeCentro(a.centros_custo),
      percentual: paraNumeroDoBanco(a.percentual),
      litros: paraNumeroDoBanco(a.litros),
      etapaLegado: a.etapa_legado,
    })),
    semSuprimento: semSuprimento.data
      ? {
          litrosSolicitados: paraNumeroDoBanco(semSuprimento.data.litros_solicitados),
          litrosSupridos: paraNumeroDoBanco(semSuprimento.data.litros_supridos),
          litrosSemSuprimento: paraNumeroDoBanco(semSuprimento.data.litros_sem_suprimento),
        }
      : null,
  };
}

/** Alocações atuais da saída, para a edição preservar a etapa de origem. */
export async function lerAlocacoesDaSaida(id: string): Promise<AlocacaoOriginal[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("abastecimento_alocacoes")
    .select("centro_custo_id, percentual, etapa_legado")
    .eq("saida_id", id)
    .order("created_at")
    .order("id");
  if (error) return null;
  return (data ?? []).map((a) => ({
    centroCustoId: a.centro_custo_id,
    percentual: paraNumeroDoBanco(a.percentual),
    etapaLegado: a.etapa_legado,
  }));
}

// ---------------------------------------------------------------------------
// Opções
// ---------------------------------------------------------------------------

export interface EquipamentoOpcao {
  id: string;
  rotulo: string;
  propriedade: string;
  /** Tem etapa no centro de custo (próprio, Colorado). Alugado não tem. */
  temEtapa: boolean;
  controlePor: string;
  /** carreta (cavalo da EMT Transportes), veiculo_leve ou maquina: decide se o odômetro é obrigatório. */
  classeConsumo: ClasseConsumo;
  placa: string | null;
  ativo: boolean;
}

/**
 * Última leitura conhecida de km e de h do veículo (`fn_comb_ultima_leitura`): do cadastro
 * pelo equipamento, da carreta de terceiro pela transportadora + placa. `antes` e `excluir`
 * fazem a edição comparar com o abastecimento de antes dela, não com ela mesma.
 */
export async function buscarUltimasLeituras(veiculo: {
  equipamentoId: string | null;
  transportadoraId: string | null;
  placa: string | null;
  antes: string | null;
  excluir: string | null;
}): Promise<UltimasLeituras> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_comb_ultima_leitura", {
    p_equipamento: veiculo.equipamentoId,
    ...(veiculo.transportadoraId ? { p_transportadora: veiculo.transportadoraId } : {}),
    ...(veiculo.placa ? { p_placa: veiculo.placa } : {}),
    ...(veiculo.antes ? { p_antes: veiculo.antes } : {}),
    ...(veiculo.excluir ? { p_excluir: veiculo.excluir } : {}),
  });
  if (error) throw new Error("Não foi possível consultar a última leitura");
  const leituras: UltimasLeituras = { km: null, h: null };
  for (const l of data ?? []) {
    const leitura = { valor: paraNumeroDoBanco(l.valor), data: l.data, origem: l.origem };
    if (l.tipo === "km") leituras.km = leitura;
    else if (l.tipo === "h") leituras.h = leitura;
  }
  return leituras;
}

/**
 * Fornecedor EMT TRANSPORTES (`configuracoes.mapa.transportadora_emt`): o abastecimento
 * dela escolhe a placa na lista dos cavalos e exige o odômetro.
 */
export async function buscarTransportadoraEmt(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("configuracoes")
    .select("valor")
    .eq("chave", "mapa.transportadora_emt")
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar a transportadora da EMT");
  return typeof data?.valor === "string" ? data.valor : null;
}

/**
 * Todos os equipamentos com a informação de etapa. A etapa é lida do centro de
 * custo, porque é o que o gatilho da saída consulta. O formulário oferece só os
 * ativos; o filtro alcança os inativos (vendido continua tendo histórico).
 */
export async function listarEquipamentos(): Promise<EquipamentoOpcao[]> {
  const supabase = await createClient();
  const [equipamentos, etapas] = await Promise.all([
    todasAsLinhas((de, ate) =>
      supabase
        .from("equipamentos")
        .select("id, codigo, descricao, placa, propriedade, controle_por, classe_consumo, ativo")
        .order("codigo", { ascending: true, nullsFirst: false })
        .order("descricao")
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("centros_custo")
        .select("equipamento_id")
        .not("equipamento_id", "is", null)
        .order("id")
        .range(de, ate),
    ),
  ]);
  if (equipamentos.erro || etapas.erro) throw new Error("Não foi possível carregar os equipamentos");

  const comEtapa = new Set(etapas.linhas.map((l) => l.equipamento_id).filter((id): id is string => id !== null));
  return equipamentos.linhas.map((e) => ({
    id: e.id,
    rotulo: rotuloEquipamento(e),
    propriedade: e.propriedade,
    temEtapa: comEtapa.has(e.id),
    controlePor: e.controle_por,
    classeConsumo: classeConsumoDe(e.classe_consumo),
    placa: e.placa,
    ativo: e.ativo,
  }));
}

export interface TransportadoraOpcao {
  id: string;
  nome: string;
  ativo: boolean;
  /**
   * `fornecedores.taxa_litro_padrao` da transportadora: a origem preenche a taxa por
   * litro com ela quando a transportadora muda (só na saída nova).
   */
  taxaLitroPadrao: number | null;
}

/** Fornecedores marcados como transportadora, ativos e inativos. */
export async function listarTransportadoras(): Promise<TransportadoraOpcao[]> {
  const supabase = await createClient();
  const { linhas, erro } = await todasAsLinhas((de, ate) =>
    supabase
      .from("fornecedores")
      .select("id, razao_social, nome_fantasia, ativo, taxa_litro_padrao")
      .eq("eh_transportadora", true)
      .order("razao_social")
      .order("id")
      .range(de, ate),
  );
  if (erro) throw new Error("Não foi possível carregar as transportadoras");
  return linhas.map((f) => ({
    id: f.id,
    nome: nomeFornecedor(f),
    ativo: f.ativo,
    taxaLitroPadrao: paraNumeroOuNulo(f.taxa_litro_padrao),
  }));
}

// ---------------------------------------------------------------------------
// FIFO da tela (o PEPS em TS da origem)
// ---------------------------------------------------------------------------

/**
 * Tudo o que o FIFO da origem lê de UM tanque: entradas, transferências (as que entram
 * e as que saem), saídas e esvaziamentos. Só os vivos (sem `excluido_em`), todos por
 * `todasAsLinhas` (um tanque tem mais de mil saídas). As datas já saem no relógio de Rio
 * Branco, o formato em que a origem compara. Null: não deu para ler.
 */
export async function lerMovimentosFifoDoTanque(tanqueId: string): Promise<MovimentosFifoTanque | null> {
  const supabase = await createClient();
  const [entradas, transferencias, saidas, esvaziamentos] = await Promise.all([
    todasAsLinhas((de, ate) =>
      supabase
        .from("combustivel_entradas")
        .select("id, tanque_id, data_hora, insumo_id, litros, valor_total")
        .eq("tanque_id", tanqueId)
        .is("excluido_em", null)
        .order("data_hora", { ascending: false })
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("combustivel_transferencias")
        .select("id, tanque_origem_id, tanque_destino_id, data_hora, insumo_id, litros, valor_total")
        .or(`tanque_origem_id.eq.${tanqueId},tanque_destino_id.eq.${tanqueId}`)
        .is("excluido_em", null)
        .order("data_hora")
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("combustivel_saidas")
        .select("id, tanque_id, data, litros, insumo_id")
        .eq("tanque_id", tanqueId)
        .is("excluido_em", null)
        .order("data")
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("combustivel_esvaziamentos")
        .select("id, tanque_id, data_hora, litros")
        .eq("tanque_id", tanqueId)
        .is("excluido_em", null)
        .order("data_hora")
        .order("id")
        .range(de, ate),
    ),
  ]);
  if (entradas.erro || transferencias.erro || saidas.erro || esvaziamentos.erro) return null;

  return {
    entradas: entradas.linhas.map((e) => ({
      id: e.id,
      depositoId: e.tanque_id,
      dataHora: relogioRioBranco(e.data_hora),
      tipoCombustivel: e.insumo_id,
      quantidadeLitros: paraNumeroDoBanco(e.litros),
      valorTotal: paraNumeroDoBanco(e.valor_total),
    })),
    transferencias: transferencias.linhas.map((t) => ({
      id: t.id,
      depositoOrigemId: t.tanque_origem_id,
      depositoDestinoId: t.tanque_destino_id,
      dataHora: relogioRioBranco(t.data_hora),
      quantidadeLitros: paraNumeroDoBanco(t.litros),
      valorTotal: paraNumeroDoBanco(t.valor_total),
      tipoCombustivel: t.insumo_id,
    })),
    saidas: saidas.linhas.map((s) => ({
      id: s.id,
      tanqueId: s.tanque_id,
      data: relogioRioBranco(s.data),
      litros: paraNumeroDoBanco(s.litros),
      tipoCombustivel: s.insumo_id,
    })),
    esvaziamentos: esvaziamentos.linhas.map((e) => ({
      id: e.id,
      depositoId: e.tanque_id,
      dataHora: relogioRioBranco(e.data_hora),
      litrosDescartados: paraNumeroDoBanco(e.litros),
    })),
  };
}

/**
 * Combustível de cada tanque para o formulário (`tipoCombustivelDoTanque`): o da entrada
 * viva mais nova e, sem entrada, o da transferência recebida mais nova
 * (`combustivelPorTanque`). Tanque sem nenhuma das duas não aparece.
 */
export async function listarCombustivelDosTanques(): Promise<Record<string, string>> {
  const supabase = await createClient();
  const [entradas, transferencias] = await Promise.all([
    todasAsLinhas((de, ate) =>
      supabase
        .from("combustivel_entradas")
        .select("tanque_id, insumo_id")
        .is("excluido_em", null)
        .order("data_hora", { ascending: false })
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("combustivel_transferencias")
        .select("tanque_destino_id, insumo_id")
        .is("excluido_em", null)
        .not("insumo_id", "is", null)
        .order("data_hora", { ascending: false })
        .order("id")
        .range(de, ate),
    ),
  ]);
  if (entradas.erro || transferencias.erro) throw new Error("Não foi possível carregar o combustível dos tanques");
  return combustivelPorTanque(
    entradas.linhas.map((l) => ({ tanqueId: l.tanque_id, insumoId: l.insumo_id })),
    transferencias.linhas.flatMap((l) =>
      l.insumo_id ? [{ tanqueId: l.tanque_destino_id, insumoId: l.insumo_id }] : [],
    ),
  );
}

/** O que a edição precisa da saída salva para a regra do snapshot da origem. */
export interface SaidaSalvaSnapshot {
  tanqueId: string | null;
  origem: string;
  precoMedioTanque: number | null;
}

export async function lerSnapshotDaSaida(id: string): Promise<SaidaSalvaSnapshot | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("combustivel_saidas")
    .select("tanque_id, origem, preco_medio_tanque")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return { tanqueId: data.tanque_id, origem: data.origem, precoMedioTanque: paraNumeroOuNulo(data.preco_medio_tanque) };
}
