"use client";

import * as React from "react";
import { X } from "lucide-react";

import {
  BlocoFiltros,
  FiltroPeriodo,
  FiltroSelect,
  FiltroSelectMulti,
  GradeKpis,
  ItemGrade,
  KPICard,
  MoneyText,
  SecaoDetalhe,
  usePersonalizacaoFiltros,
} from "@/components/canonicos";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { agregarPedidos } from "@/modules/frete/_shared/pedreira";
import {
  abastecimentosPorEmpresa,
  alternarCruzado,
  analisarFretes,
  analisarMateriais,
  cardsDeSaldo,
  cardsTopo,
  cruzarAbastecimentos,
  cruzarFretes,
  cruzarPagamentos,
  cruzarPedidos,
  custoMaterialFrete,
  definirCruzado,
  DIMENSOES_DO_TOPO,
  fornecedoresDeMaterialDosCards,
  gastoPorObra,
  gastoTransportePorPedreira,
  ID_OUTROS,
  janelaDeComparacao,
  materialTransportado,
  opcoesCruzadasFacetadas,
  opcoesLocaisFacetadas,
  opcoesObrasFacetadas,
  pagamentosEmpresaMetodo,
  pagamentosPorEmpresa,
  passivoEmt,
  recortarBases,
  resumoPorTransportadora,
  ROTULO_DIMENSAO,
  rotuloCruzado,
  tabelaSaldoPedreira,
  ultimoPrecoPorMaterial,
  variacao,
  type CompararCom,
  type DadosPainel,
  type DimensaoCruzada,
  type FiltrosCruzados,
  type FiltrosLocais,
} from "@/modules/frete/painel/calculo";
import { CardsSaldo, corDoSaldoAPagar } from "@/modules/frete/painel/components/cards-saldo";
import { EvolucaoGrafico, MaterialVsFreteGrafico } from "@/modules/frete/painel/components/graficos";
import { RankingBarras } from "@/modules/frete/painel/components/ranking-barras";
import { RotasCarretas } from "@/modules/frete/carretas-emt/components/rotas-carretas";
import { chaveDaRota } from "@/modules/frete/carretas-emt/rotas";
import { rotasDoPainel } from "@/modules/frete/painel/rotas";
import {
  AbastecimentosTabela,
  CustoMaterialFreteTabela,
  EmpresaMetodoTabela,
  GastoTransporteTabela,
  MaterialTransportadoTabela,
  PagamentosEmpresaTabela,
  ResumoTransportadoraTabela,
  SaldoPedreiraTabela,
  UltimoPrecoTabela,
  numero,
  diaBR,
} from "@/modules/frete/painel/components/tabelas";

const OPCOES_COMPARAR = [
  { valor: "periodo_anterior", rotulo: "Período anterior" },
  { valor: "ano_anterior", rotulo: "Mesmo período ano anterior" },
  { valor: "custom", rotulo: "Período customizado" },
];

const TODOS_DA_DIMENSAO: Record<DimensaoCruzada, string> = {
  transportadora: "Todas as transportadoras",
  obraId: "Todas as obras",
  insumoId: "Todos os materiais",
  origem: "Todas as pedreiras",
  destino: "Todos os destinos",
  mes: "Todos os meses",
  metodo: "Todos os métodos",
  pagoPor: "Todos os pagadores",
  fornecedorId: "Todos os fornecedores",
};

function plural(n: number, um: string, varios: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
}

function toneladas(valor: number, casas = 1): string {
  return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: casas })} t`;
}

/** O DeltaChip da origem em texto: "↑ 12,3%", "novo". Aumento é verde (sem inverter). */
function Variacao({ atual, anterior }: { atual: number; anterior: number | null }) {
  if (anterior === null) return null;
  const v = variacao(atual, anterior);
  if (v === null) return null;
  if (v.tipo === "novo") return <span className="text-muted-foreground">novo</span>;
  const seta = v.valor === 0 ? "→" : v.valor > 0 ? "↑" : "↓";
  return (
    <span className={cn("font-medium", v.valor > 0 ? "text-status-aprovado" : v.valor < 0 ? "text-status-rejeitado" : "text-muted-foreground")}>
      {seta} {numero(Math.abs(v.valor), 1)}%
    </span>
  );
}

export interface PainelFreteProps {
  dados: DadosPainel;
  opcoesCards: { valor: string; rotulo: string }[];
  podeConfigurarCards: boolean;
  veAbastecimentos: boolean;
  hrefContaCorrente?: string;
}

/**
 * O Dashboard do Frete da origem: filtros do topo (obra, período, comparar com),
 * cross-filter por clique (cada gráfico aplica todos os filtros cruzados menos o da
 * própria dimensão) e as tabelas com filtros locais. Toda a conta está em `calculo.ts`.
 */
export function PainelFrete({ dados, opcoesCards, podeConfigurarCards, veAbastecimentos, hrefContaCorrente }: PainelFreteProps) {
  const { nomes } = dados;
  const [obraIds, setObraIds] = React.useState<string[]>([]);
  const [de, setDe] = React.useState("");
  const [ate, setAte] = React.useState("");
  const [comparar, setComparar] = React.useState<CompararCom>("none");
  const [compDe, setCompDe] = React.useState("");
  const [compAte, setCompAte] = React.useState("");
  const [cruzados, setCruzados] = React.useState<FiltrosCruzados>({});
  const [metricaMensal, setMetricaMensal] = React.useState<"valor" | "toneladas">("valor");

  const alternar = React.useCallback(
    (dim: DimensaoCruzada) => (valor: string) => setCruzados((atual) => alternarCruzado(atual, dim, valor)),
    [],
  );

  const filtros = React.useMemo(() => ({ obraIds, de, ate }), [obraIds, de, ate]);
  const janela = janelaDeComparacao(comparar, de, ate, compDe, compAte);

  const calc = React.useMemo(() => {
    const bases = recortarBases(dados, filtros);
    const fretesF = cruzarFretes(bases.fretes, cruzados);
    const pagamentosF = cruzarPagamentos(bases.pagamentos, cruzados);
    const abastF = cruzarAbastecimentos(bases.abastecimentos, cruzados);
    const pedidosF = cruzarPedidos(bases.pedidos, cruzados);
    return {
      bases,
      fretesF,
      pagamentosF,
      abastF,
      pedidosF,
      pedidosAgregados: agregarPedidos(pedidosF),
      fretes: analisarFretes(bases, cruzados, nomes),
      materiais: analisarMateriais(bases, cruzados, nomes),
    };
  }, [dados, filtros, cruzados, nomes]);

  // As rotas seguem todos os filtros menos a própria rota (origem e destino), para a tabela
  // continuar mostrando as outras e a escolhida ficar acesa no mapa.
  const rotas = React.useMemo(
    () => rotasDoPainel(cruzarFretes(calc.bases.fretes, { ...cruzados, origem: undefined, destino: undefined }), dados.mapa, de, ate),
    [calc.bases.fretes, cruzados, dados.mapa, de, ate],
  );
  // Rota acesa no mapa só quando a escolha é UMA origem e UM destino.
  const rotaSelecionada =
    cruzados.origem?.length === 1 && cruzados.destino?.length === 1 ? chaveDaRota(cruzados.origem[0]!, cruzados.destino[0]!) : "";
  const selecionarRota = React.useCallback(
    (chave: string | null) => {
      const rota = chave ? rotas.find((r) => r.chave === chave) : undefined;
      setCruzados((atual) => ({
        ...atual,
        origem: rota ? [rota.origem.id] : undefined,
        destino: rota ? [rota.destino.id] : undefined,
      }));
    },
    [rotas],
  );

  const topo = cardsTopo(dados, filtros, cruzados, janela);
  const passivo = React.useMemo(() => passivoEmt(dados.saldos), [dados.saldos]);
  const cards = React.useMemo(() => cardsDeSaldo(dados.cardsIds, nomes.fornecedor, dados.saldos), [dados.cardsIds, nomes.fornecedor, dados.saldos]);
  const sempreVisiveis = React.useMemo(
    () => fornecedoresDeMaterialDosCards(dados.cardsIds, nomes, dados.transportadoras),
    [dados.cardsIds, nomes, dados.transportadoras],
  );
  // Facetado (ver `_shared/filtros-facetados`): a obra só oferece as que têm frete no
  // período e nos filtros cruzados. "Comparar com" é modo de visão, fica de fora.
  const obras = React.useMemo(
    () => opcoesObrasFacetadas(dados.fretes, filtros, cruzados, nomes),
    [dados.fretes, filtros, cruzados, nomes],
  );
  // Os filtros do topo que valem para a página toda (transportadora a mês). São os mesmos
  // filtros do clique nos gráficos: marcar no topo acende a barra, clicar na barra marca no topo.
  const opcoesTopo = React.useMemo(() => opcoesCruzadasFacetadas(calc.bases, cruzados, nomes), [calc.bases, cruzados, nomes]);

  // Os filtros locais das tabelas facetam sobre os fretes do recorte.
  const opcoesLocais = React.useCallback(
    (f: FiltrosLocais) => opcoesLocaisFacetadas(calc.fretesF, f, nomes),
    [calc.fretesF, nomes],
  );

  // Calculadas aqui para a tabela vazia ficar fora da grade (sem card em branco).
  const empresaMetodo = pagamentosEmpresaMetodo(calc.pagamentosF);
  const abastecimentos = abastecimentosPorEmpresa(calc.abastF, nomes);
  const pagamentosEmpresa = pagamentosPorEmpresa(calc.pagamentosF, calc.abastF);

  // Um chip por item marcado: cada um sai sozinho.
  const chips = (Object.keys(cruzados) as DimensaoCruzada[]).flatMap((dim) => (cruzados[dim] ?? []).map((valor) => ({ dim, valor })));
  const temCruzado = chips.length > 0;
  const temFiltroTopo = obraIds.length > 0 || de !== "" || ate !== "" || temCruzado;
  const { fretes: af, materiais: am } = calc;

  // Ordem e largura dos filtros por usuário, no "Personalizar tela".
  const personalizacaoFiltros = usePersonalizacaoFiltros("frete.painel.filtros", [
    "obra",
    ...DIMENSOES_DO_TOPO,
    "periodo",
    "comparar",
    "comparar-periodo",
  ]);

  return (
    <div className="flex flex-col gap-6">
      <BlocoFiltros
        personalizacao={personalizacaoFiltros}
        campos={[
          {
            id: "obra",
            rotulo: "Obra",
            elemento: (
              <FiltroSelectMulti valores={obraIds} onValoresChange={setObraIds} opcoes={obras} placeholder="Obra" todosRotulo="Todas as obras" />
            ),
          },
          ...DIMENSOES_DO_TOPO.map((dim) => ({
            id: dim,
            rotulo: ROTULO_DIMENSAO[dim],
            elemento: (
              <FiltroSelectMulti
                valores={[...(cruzados[dim] ?? [])]}
                onValoresChange={(valores) => setCruzados((c) => definirCruzado(c, dim, valores))}
                opcoes={opcoesTopo[dim]}
                placeholder={ROTULO_DIMENSAO[dim]}
                todosRotulo={TODOS_DA_DIMENSAO[dim]}
              />
            ),
          })),
          {
            id: "periodo",
            rotulo: "Período",
            elemento: (
              <FiltroPeriodo
                de={de}
                ate={ate}
                rotulo="Data"
                onPeriodoChange={(novoDe, novoAte) => {
                  setDe(novoDe);
                  setAte(novoAte);
                }}
              />
            ),
          },
          {
            id: "comparar",
            rotulo: "Comparar com",
            elemento:
              de && ate ? (
                <FiltroSelect
                  valor={comparar === "none" ? "" : comparar}
                  onValorChange={(v) => setComparar((v || "none") as CompararCom)}
                  opcoes={OPCOES_COMPARAR}
                  todosRotulo="Sem comparação"
                />
              ) : (
                <span className="flex h-8 w-52 items-center text-detalhe text-muted-foreground">Escolha o período para comparar</span>
              ),
          },
          ...(comparar === "custom" && de && ate
            ? [
                {
                  id: "comparar-periodo",
                  rotulo: "Período de comparação",
                  elemento: (
                    <FiltroPeriodo
                      de={compDe}
                      ate={compAte}
                      rotulo="Comparação"
                      onPeriodoChange={(novoDe, novoAte) => {
                        setCompDe(novoDe);
                        setCompAte(novoAte);
                      }}
                    />
                  ),
                },
              ]
            : []),
        ]}
        acoesEsquerda={
          temFiltroTopo || janela ? (
            <>
              {temFiltroTopo ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setObraIds([]);
                    setDe("");
                    setAte("");
                    setComparar("none");
                    setCruzados({});
                  }}
                >
                  Limpar filtros
                </Button>
              ) : null}
              {janela ? (
                <span className="text-detalhe text-muted-foreground">
                  Comparando com {diaBR(janela.inicio)} a {diaBR(janela.fim)}
                </span>
              ) : null}
            </>
          ) : undefined
        }
      />

      {chips.length > 0 ? (
        <div className="-mt-3 flex flex-wrap items-center gap-2">
          <span className="text-legenda uppercase tracking-wide text-muted-foreground">Filtros ativos</span>
          {chips.map(({ dim, valor }) => (
            <Button key={`${dim}:${valor}`} type="button" variant="outline" size="sm" onClick={() => setCruzados((c) => alternarCruzado(c, dim, valor))}>
              <span className="text-muted-foreground">{ROTULO_DIMENSAO[dim]}:</span> {rotuloCruzado(dim, valor, nomes)}
              <X aria-hidden className="size-3.5" />
            </Button>
          ))}
          <Button type="button" variant="ghost" size="sm" onClick={() => setCruzados({})}>
            Limpar todos
          </Button>
        </div>
      ) : null}

      <GradeKpis id="frete.painel.resumo" titulo="Resumo">
        <KPICard
          titulo="Total fretes"
          valor={<MoneyText valor={topo.totalFretes} />}
          detalhe={
            <span className="flex flex-wrap gap-x-2">
              <span>{plural(topo.qtdFretes, "frete", "fretes")}</span>
              <Variacao atual={topo.totalFretes} anterior={topo.totalFretesComparado} />
              {topo.totalFretesComparado !== null ? (
                <span>
                  anterior: <MoneyText valor={topo.totalFretesComparado} />
                </span>
              ) : null}
            </span>
          }
        />
        <KPICard
          titulo="Pagamentos EMT"
          valor={<MoneyText valor={topo.pagosPelaEmt} />}
          detalhe={
            <span className="flex flex-wrap gap-x-2">
              <span>{plural(topo.qtdPagamentosEmt, "pagamento", "pagamentos")}</span>
              <Variacao atual={topo.pagosPelaEmt} anterior={topo.pagosPelaEmtComparado} />
              {topo.pagosPelaEmtComparado !== null ? (
                <span>
                  anterior: <MoneyText valor={topo.pagosPelaEmtComparado} />
                </span>
              ) : null}
            </span>
          }
        />
        <KPICard
          titulo="A pagar EMT"
          valor={
            <span className={corDoSaldoAPagar(passivo.total)}>
              <MoneyText valor={passivo.total} />
            </span>
          }
          detalhe={
            <span className="flex flex-col">
              {passivo.linhas.map((l) => (
                <span key={l.id}>
                  {l.nome}: <MoneyText valor={l.saldo} />
                </span>
              ))}
            </span>
          }
        />
      </GradeKpis>

      <CardsSaldo
        cards={cards}
        cardsIds={dados.cardsIds}
        opcoes={opcoesCards}
        podeConfigurar={podeConfigurarCards}
        hrefContaCorrente={hrefContaCorrente}
      />

      <GradeKpis id="frete.painel.fretes" titulo="Análise de fretes">
        <KPICard titulo="Total de fretes" valor={<MoneyText valor={af.totalFretes} />} detalhe={`${plural(af.qtdFretes, "frete", "fretes")} no período`} />
        <KPICard
          titulo="Volume transportado"
          valor={toneladas(af.totalToneladas)}
          detalhe={`${af.totalKm.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} km percorridos`}
        />
        <KPICard
          titulo="Custo médio"
          valor={<MoneyText valor={af.custoMedioPorTon} />}
          detalhe={
            <span>
              por tonelada · <MoneyText valor={af.custoMedioPorKm} />
              /km
            </span>
          }
        />
        <KPICard
          titulo="Carretas em trânsito"
          valor={af.carretasEmTransito.toLocaleString("pt-BR")}
          detalhe={`${plural(af.fretesEmTransito, "frete", "fretes")} sem data de chegada`}
        />
      </GradeKpis>

      {/* Os blocos da análise numa grade só, que cada pessoa arruma. A largura padrão é a de antes. */}
      <GradeKpis id="frete.painel.graficos-fretes" titulo="Gráficos de fretes" vao="amplo">
        <ItemGrade titulo="Evolução mensal" larguraPadrao={8}>
          <SecaoDetalhe
            card
            titulo="Evolução mensal"
            acao={
              <div className="inline-flex rounded-md border border-border p-0.5">
                {(["valor", "toneladas"] as const).map((m) => (
                  <Button
                    key={m}
                    type="button"
                    size="sm"
                    variant={metricaMensal === m ? "secondary" : "ghost"}
                    aria-pressed={metricaMensal === m}
                    onClick={() => setMetricaMensal(m)}
                  >
                    {m === "valor" ? "R$" : "Toneladas"}
                  </Button>
                ))}
              </div>
            }
          >
            {af.evolucaoMensal.length === 0 ? (
              <p className="py-6 text-center text-detalhe text-muted-foreground">Nenhum frete no período selecionado.</p>
            ) : (
              <EvolucaoGrafico
                dados={af.evolucaoMensal.map((m) => ({
                  ym: m.ym,
                  rotulo: m.rotulo,
                  barra: metricaMensal === "valor" ? m.valor : m.toneladas,
                  contagem: m.qtd,
                }))}
                unidade={metricaMensal}
                nomeBarra={metricaMensal === "valor" ? "Valor (R$)" : "Toneladas"}
                nomeContagem="Qtd fretes"
                selecionados={cruzados.mes}
                onAlternarMes={alternar("mes")}
              />
            )}
          </SecaoDetalhe>
        </ItemGrade>
        <ItemGrade titulo="Top transportadoras" larguraPadrao={4}>
          <SecaoDetalhe card titulo="Top transportadoras">
            <RankingBarras
              itens={af.topTransportadoras.map((t) => ({ id: t.id, rotulo: t.nome, valor: t.valor, detalhe: plural(t.qtd, "frete", "fretes") }))}
              selecionados={cruzados.transportadora}
              onAlternar={alternar("transportadora")}
              vazio="Sem dados de transportadoras."
            />
          </SecaoDetalhe>
        </ItemGrade>
        <ItemGrade titulo="Gasto por obra" larguraPadrao={6}>
          <SecaoDetalhe card titulo="Gasto por obra">
            <RankingBarras
              itens={af.topObras.map((t) => ({ id: t.id, rotulo: t.nome, valor: t.valor, detalhe: plural(t.qtd, "frete", "fretes") }))}
              selecionados={cruzados.obraId}
              onAlternar={alternar("obraId")}
              vazio="Sem fretes vinculados a obra."
            />
          </SecaoDetalhe>
        </ItemGrade>
        <ItemGrade titulo="Top materiais" larguraPadrao={6}>
          <SecaoDetalhe card titulo="Top materiais">
            <RankingBarras
              itens={af.topMateriais.map((t) => ({ id: t.id, rotulo: t.nome, valor: t.valor, detalhe: toneladas(t.toneladas) }))}
              selecionados={cruzados.insumoId}
              onAlternar={alternar("insumoId")}
              vazio="Sem materiais transportados."
            />
          </SecaoDetalhe>
        </ItemGrade>
        <ItemGrade titulo="Pagamentos por método" larguraPadrao={4}>
          <SecaoDetalhe card titulo="Pagamentos por método">
            <RankingBarras
              itens={af.pagamentosPorMetodo.map((p) => ({
                id: p.id,
                rotulo: p.nome,
                valor: p.valor,
                detalhe: `${numero(af.totalPagamentosMetodo > 0 ? (p.valor / af.totalPagamentosMetodo) * 100 : 0, 1)}% · ${plural(p.qtd, "pagamento", "pagamentos")}`,
              }))}
              selecionados={cruzados.metodo}
              onAlternar={alternar("metodo")}
              vazio="Sem pagamentos no período."
            />
          </SecaoDetalhe>
        </ItemGrade>
        <ItemGrade titulo="Top pedreiras / origens" larguraPadrao={8}>
          <SecaoDetalhe card titulo="Top pedreiras / origens">
            <RankingBarras
              itens={af.topPedreiras.map((p) => ({
                id: p.id,
                rotulo: p.nome,
                valor: p.valor,
                detalhe: (
                  <span>
                    {toneladas(p.toneladas)} · <MoneyText valor={p.custoMedio} />/t
                  </span>
                ),
              }))}
              selecionados={cruzados.origem}
              onAlternar={alternar("origem")}
              vazio="Sem dados de origem."
            />
          </SecaoDetalhe>
        </ItemGrade>
      </GradeKpis>

      <GradeKpis id="frete.painel.rotas" titulo="Rotas dos fretes" vao="amplo">
        <ItemGrade titulo="Rotas dos fretes" larguraPadrao={12}>
          <section className="flex flex-col gap-2">
            <div>
              <h2 className="text-secao font-semibold">Rotas dos fretes</h2>
              <p className="text-detalhe text-muted-foreground">
                Produção de frete por rota, de todas as transportadoras, com o km pela estrada, o km lançado e o tempo médio de
                viagem. Clicar numa rota filtra o painel por ela.
              </p>
            </div>
            {rotas.length > 0 ? (
              <RotasCarretas rotas={rotas} alertas={[]} rotaSelecionada={rotaSelecionada} onSelecionarRota={selecionarRota} podeConferir={false} />
            ) : (
              <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-detalhe text-muted-foreground">
                Nenhum frete com origem e destino nos filtros escolhidos.
              </p>
            )}
          </section>
        </ItemGrade>
      </GradeKpis>

      <div className="flex flex-col gap-4">
        <div>
          <p className="text-legenda uppercase tracking-wide text-muted-foreground">Compras de material</p>
          <h2 className="text-secao font-semibold">Análise de materiais</h2>
        </div>
        <GradeKpis id="frete.painel.materiais" titulo="Análise de materiais">
          <KPICard
            titulo="Total comprado"
            valor={<MoneyText valor={am.totalComprado} />}
            detalhe={`${plural(am.pedidosEmitidos, "pedido", "pedidos")} · ${plural(am.materiaisDistintos, "material", "materiais")}`}
          />
          <KPICard
            titulo="Quantidade comprada"
            valor={am.qtdComprada.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
            detalhe="unidades / toneladas adquiridas"
          />
          <KPICard titulo="Pedidos emitidos" valor={am.pedidosEmitidos} detalhe={`${am.materiaisDistintos} materiais distintos`} />
          <KPICard
            titulo="Top material"
            valor={<span className="text-corpo">{am.topMaterial.nome}</span>}
            detalhe={am.topMaterial.valor > 0 ? <MoneyText valor={am.topMaterial.valor} /> : "Sem compras"}
          />
        </GradeKpis>
        <GradeKpis id="frete.painel.graficos-materiais" titulo="Gráficos de materiais" vao="amplo">
          <ItemGrade titulo="Evolução de compras" larguraPadrao={8}>
            <SecaoDetalhe card titulo="Evolução de compras">
              {am.evolucao.length === 0 ? (
                <p className="py-6 text-center text-detalhe text-muted-foreground">Nenhuma compra de material no período.</p>
              ) : (
                <EvolucaoGrafico
                  dados={am.evolucao.map((m) => ({ ym: m.ym, rotulo: m.rotulo, barra: m.valor, contagem: m.qtdPedidos }))}
                  unidade="valor"
                  nomeBarra="Valor (R$)"
                  nomeContagem="Pedidos"
                  selecionados={cruzados.mes}
                  onAlternarMes={alternar("mes")}
                />
              )}
            </SecaoDetalhe>
          </ItemGrade>
          <ItemGrade titulo="Top fornecedores" larguraPadrao={4}>
            <SecaoDetalhe card titulo="Top fornecedores">
              <RankingBarras
                itens={am.topFornecedores.map((f) => ({ id: f.id, rotulo: f.nome, valor: f.valor, detalhe: plural(f.pedidos, "pedido", "pedidos") }))}
                selecionados={cruzados.fornecedorId}
                onAlternar={alternar("fornecedorId")}
                vazio="Sem fornecedores no período."
              />
            </SecaoDetalhe>
          </ItemGrade>
          <ItemGrade titulo="Top materiais comprados" larguraPadrao={8}>
            <SecaoDetalhe card titulo="Top materiais comprados">
              <RankingBarras
                itens={am.topMateriais.map((m) => ({
                  id: m.id,
                  rotulo: m.nome,
                  valor: m.valor,
                  detalhe: (
                    <span>
                      qtd {m.qtd.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} · médio <MoneyText valor={m.precoMedio} />
                      /un · último <MoneyText valor={m.ultimoPreco} />
                    </span>
                  ),
                }))}
                selecionados={cruzados.insumoId}
                onAlternar={alternar("insumoId")}
                vazio="Sem materiais comprados."
              />
            </SecaoDetalhe>
          </ItemGrade>
          <ItemGrade titulo="Distribuição por material" larguraPadrao={4}>
            <SecaoDetalhe card titulo="Distribuição por material">
              <RankingBarras
                itens={am.distribuicao.map((d) => ({
                  id: d.id,
                  rotulo: d.nome,
                  valor: d.valor,
                  agregado: d.id === ID_OUTROS,
                  detalhe: `${numero(am.totalDistribuicao > 0 ? (d.valor / am.totalDistribuicao) * 100 : 0, 1)}% do gasto`,
                }))}
                selecionados={cruzados.insumoId}
                onAlternar={alternar("insumoId")}
                vazio="Sem materiais comprados."
              />
            </SecaoDetalhe>
          </ItemGrade>
          <ItemGrade titulo="Custo material vs custo de frete" larguraPadrao={12}>
            <SecaoDetalhe card titulo="Custo material vs custo de frete">
              {am.materialVsFrete.length === 0 ? (
                <p className="py-6 text-center text-detalhe text-muted-foreground">Sem dados para comparar.</p>
              ) : (
                <MaterialVsFreteGrafico dados={am.materialVsFrete} onAlternarMaterial={alternar("insumoId")} />
              )}
            </SecaoDetalhe>
          </ItemGrade>
        </GradeKpis>
      </div>

      {/* Tabelas: cada uma é um card da grade, a pessoa muda o tamanho, a ordem
          e tira da tela; com altura escolhida a tabela rola por dentro. As que
          somem sem dado ficam fora da grade para não deixar card vazio. */}
      <GradeKpis id="frete.painel.tabelas" titulo="Tabelas" vao="amplo">
        <ItemGrade titulo="Resumo por transportadora" larguraPadrao={12}>
          <ResumoTransportadoraTabela calcular={(f) => resumoPorTransportadora(calc.fretesF, f, nomes)} opcoes={opcoesLocais} />
        </ItemGrade>
        {empresaMetodo.linhas.length > 0 ? (
          <ItemGrade titulo="Pagamentos por empresa e método" larguraPadrao={12}>
            <EmpresaMetodoTabela dados={empresaMetodo} />
          </ItemGrade>
        ) : null}
        {!veAbastecimentos || abastecimentos.empresas.length > 0 ? (
          <ItemGrade titulo="Abastecimentos em tanque externo" larguraPadrao={12}>
            <AbastecimentosTabela dados={abastecimentos} semPermissao={!veAbastecimentos} />
          </ItemGrade>
        ) : null}
        <ItemGrade titulo="Pedidos de material por fornecedor" larguraPadrao={12}>
          <SaldoPedreiraTabela
            calcular={(f) => tabelaSaldoPedreira(calc.pedidosF, calc.fretesF, f, sempreVisiveis, nomes)}
            nomes={nomes}
          />
        </ItemGrade>
        <ItemGrade titulo="Custo material + frete por pedreira e local de entrega" larguraPadrao={12}>
          <CustoMaterialFreteTabela calcular={(f) => custoMaterialFrete(calc.fretesF, calc.pedidosAgregados, f, nomes)} nomes={nomes} />
        </ItemGrade>
        <ItemGrade titulo="Gasto com transporte por material e pedreira" larguraPadrao={12}>
          <GastoTransporteTabela calcular={(f) => gastoTransportePorPedreira(calc.fretesF, f, nomes)} opcoes={opcoesLocais} nomes={nomes} />
        </ItemGrade>
        <ItemGrade titulo="Material transportado" larguraPadrao={12}>
          <MaterialTransportadoTabela calcular={(f) => materialTransportado(calc.fretesF, f)} opcoes={opcoesLocais} nomes={nomes} />
        </ItemGrade>
        {pagamentosEmpresa.linhas.length > 0 ? (
          <ItemGrade titulo="Pagamentos por empresa" larguraPadrao={12}>
            <PagamentosEmpresaTabela dados={pagamentosEmpresa} />
          </ItemGrade>
        ) : null}

        <ItemGrade titulo="Gasto por obra" larguraPadrao={12}>
          <SecaoDetalhe titulo="Gasto por obra">
            {(() => {
              const linhas = gastoPorObra(calc.fretesF, nomes);
              if (linhas.length === 0) return <p className="text-detalhe text-muted-foreground">Sem dados</p>;
              return (
                <ul className="divide-y divide-border rounded-md border border-border bg-card text-detalhe">
                  {linhas.map((l) => (
                    <li key={l.id} className="flex items-center justify-between px-3 py-2">
                      <span>{l.nome}</span>
                      <MoneyText valor={l.valor} className="font-medium" />
                    </li>
                  ))}
                </ul>
              );
            })()}
          </SecaoDetalhe>
        </ItemGrade>

        <ItemGrade titulo="Último preço por material" larguraPadrao={12}>
          <UltimoPrecoTabela linhas={ultimoPrecoPorMaterial(calc.pedidosF, calc.fretesF, nomes)} />
        </ItemGrade>
      </GradeKpis>
    </div>
  );
}
