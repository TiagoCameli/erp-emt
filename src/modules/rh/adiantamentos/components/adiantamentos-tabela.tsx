"use client";

import * as React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ExternalLink,
  HandCoins,
  MoreHorizontal,
  Plus,
  Receipt,
  Wallet,
} from "lucide-react";
import { toast } from "@/components/canonicos/toast";

import {
  CelulaVazia,
  colunaDinheiro,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroPeriodo,
  FiltroSelect,
  FiltroSelectMulti,
  FiltroValor,
  MoneyText,
  StatusBadge,
} from "@/components/canonicos";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { formatarData } from "@/lib/formatadores";
import { removerAdiantamento } from "@/modules/rh/adiantamentos/actions";
import { dividirEmParcelas } from "@/modules/rh/adiantamentos/parcelamento";
import type { AdiantamentoLista } from "@/modules/rh/adiantamentos/queries";
import { naFaixa, noPeriodo } from "@/modules/rh/_shared/filtros";
import { filtrarFacetado, juntarSelecao, selecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import type { FormaPagamentoOpcao } from "@/modules/financeiro/lancamentos/queries";
import type { ColaboradorOpcao } from "@/modules/rh/_shared/queries";
import { AdiantamentoFormDrawer } from "./adiantamento-form-drawer";
import { AdiantamentoParcelasDialog } from "./adiantamento-parcelas-dialog";
import { QuitarSaldoDialog } from "./quitar-saldo-dialog";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";

/** Opções do filtro de situação: espelham a coluna Situação da tabela. */
const OPCOES_SITUACAO = [
  { valor: "aberto", rotulo: "Em aberto" },
  { valor: "folha", rotulo: "Na folha" },
];

export interface AdiantamentosTabelaProps {
  adiantamentos: AdiantamentoLista[];
  colaboradores: ColaboradorOpcao[];
  formasPagamento: FormaPagamentoOpcao[];
  podeCriar: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
  /** Permissão para abrir o lançamento no Financeiro (financeiro.lancamentos:ver). */
  podeVerLancamento: boolean;
  /** Permissão para abrir a folha que descontou a parcela (rh.folha:ver). */
  podeVerFolha: boolean;
}

/** Competência (yyyy-MM-01) como MM/AAAA. */
function formatarCompetencia(competencia: string): string {
  const [ano, mes] = competencia.split("-");
  return `${mes}/${ano}`;
}

/**
 * Valor "de cada parcela" para o rótulo resumido da tabela ("3x de R$
 * 400,00"): a base da divisão, sem a sobra de centavos que a primeira
 * parcela carrega (índice 1, não 0). Informativo — os valores exatos de
 * cada parcela (que podem variar com sobra empurrada por folha) estão no
 * detalhe ("Ver parcelas").
 */
function valorParcelaRotulo(valor: number, parcelasTotal: number): number {
  if (parcelasTotal <= 1) return valor;
  return dividirEmParcelas(valor, parcelasTotal)[1] ?? valor;
}

/** Opções do filtro de competência: cada mês presente na listagem. */
function opcoesCompetencia(adiantamentos: AdiantamentoLista[]) {
  const vistos = new Map<string, string>();
  for (const item of adiantamentos) {
    if (!vistos.has(item.competencia)) {
      vistos.set(item.competencia, formatarCompetencia(item.competencia));
    }
  }
  return [...vistos.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([valor, rotulo]) => ({ valor, rotulo }));
}

/**
 * Listagem de adiantamentos: busca por colaborador, filtro por competência,
 * criação, edição e exclusão no drawer. Editar e excluir só aparecem para
 * adiantamentos em aberto (fora de folha) e com permissão.
 */
export function AdiantamentosTabela({
  adiantamentos,
  colaboradores,
  formasPagamento,
  podeCriar,
  podeEditar,
  podeExcluir,
  podeVerLancamento,
  podeVerFolha,
}: AdiantamentosTabelaProps) {
  const [busca, setBusca] = useFiltroSessao("busca", "");
  const [competencia, setCompetencia] = useFiltroSessao("competencia", "");
  const [colaboradorId, setColaboradorId] = useFiltroSessao("colaboradorId", "");
  const [situacao, setSituacao] = useFiltroSessao("situacao", "");
  const [dataDe, setDataDe] = useFiltroSessao("dataDe", "");
  const [dataAte, setDataAte] = useFiltroSessao("dataAte", "");
  const [valorDe, setValorDe] = useFiltroSessao("valorDe", "");
  const [valorAte, setValorAte] = useFiltroSessao("valorAte", "");

  const [drawerAberto, setDrawerAberto] = React.useState(false);
  const [emEdicao, setEmEdicao] = React.useState<AdiantamentoLista | null>(
    null,
  );

  const [confirmarAberto, setConfirmarAberto] = React.useState(false);
  const [aExcluir, setAExcluir] = React.useState<AdiantamentoLista | null>(
    null,
  );

  const [verParcelas, setVerParcelas] = React.useState<AdiantamentoLista | null>(
    null,
  );
  const [aQuitar, setAQuitar] = React.useState<AdiantamentoLista | null>(null);

  function abrirNovo() {
    setEmEdicao(null);
    setDrawerAberto(true);
  }

  function abrirEdicao(adiantamento: AdiantamentoLista) {
    setEmEdicao(adiantamento);
    setDrawerAberto(true);
  }

  function pedirExclusao(adiantamento: AdiantamentoLista) {
    setAExcluir(adiantamento);
    setConfirmarAberto(true);
  }

  async function confirmarExclusao() {
    if (!aExcluir) return;
    const resultado = await removerAdiantamento(aExcluir.id);
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success("Adiantamento excluído");
  }

  const opcoesMes = React.useMemo(
    () => opcoesCompetencia(adiantamentos),
    [adiantamentos],
  );

  const opcoesColaborador = React.useMemo(
    () =>
      colaboradores.map((colaborador) => ({
        valor: colaborador.id,
        rotulo: colaborador.nome,
      })),
    [colaboradores],
  );

  // Filtro em memória: a tela carrega todos os adiantamentos (sem paginação
  // server-side), então o total exibido continua sendo o total real. Facetado:
  // colaborador e situação só oferecem o que existe na lista filtrada pelos
  // outros (ver `_shared/filtros-facetados`). A competência é filtro de data:
  // restringe os outros, mas mantém a lista de meses inteira.
  const { linhas: dados, opcoes } = React.useMemo(() => {
    return filtrarFacetado(
      adiantamentos,
      {
        colaborador: {
          selecionados: selecaoMulti(colaboradorId),
          chave: (item) => item.colaboradorId,
        },
        situacao: {
          selecionados: selecao(situacao),
          chave: (item) => (item.naFolha ? "folha" : "aberto"),
        },
      },
      [
        (item) => !competencia || selecaoMulti(competencia).includes(item.competencia),
        (item) => noPeriodo(item.data, dataDe, dataAte),
        (item) => naFaixa(item.valor, valorDe, valorAte),
        // Busca universal (src/lib/busca.ts): tudo o que a linha carrega.
        (item) =>
          casaBusca(
            textoPesquisavel(
              item.colaboradorNome,
              item.descricao,
              item.lancamentoNumero,
              item.naFolha ? "na folha" : "em aberto",
              { valor: item.valor },
              { valor: item.saldo },
              { data: item.data },
              { mes: item.competencia },
            ),
            busca,
          ),
      ],
    );
  }, [
    adiantamentos,
    busca,
    competencia,
    colaboradorId,
    situacao,
    dataDe,
    dataAte,
    valorDe,
    valorAte,
  ]);

  const colunas = React.useMemo<ColumnDef<AdiantamentoLista, unknown>[]>(() => {
    const base: ColumnDef<AdiantamentoLista, unknown>[] = [
      {
        accessorKey: "colaboradorNome",
        header: "Colaborador",
        cell: ({ row }) => (
          <span className="font-medium">{row.original.colaboradorNome}</span>
        ),
      },
      {
        accessorKey: "competencia",
        header: "Competência",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatarCompetencia(row.original.competencia)}
          </span>
        ),
      },
      colunaDinheiro<AdiantamentoLista>("valor", "Valor"),
      {
        id: "parcelamento",
        header: "Parcelamento",
        cell: ({ row }) => {
          const { valor, parcelasTotal } = row.original;
          if (parcelasTotal <= 1) return <span>À vista</span>;
          return (
            <span className="tabular-nums">
              {parcelasTotal}x de{" "}
              <MoneyText
                valor={valorParcelaRotulo(valor, parcelasTotal)}
                className="inline"
              />
            </span>
          );
        },
      },
      colunaDinheiro<AdiantamentoLista>("saldo", "Saldo"),
      {
        accessorKey: "data",
        header: "Data",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatarData(row.original.data)}
          </span>
        ),
      },
      {
        accessorKey: "naFolha",
        header: "Situação",
        cell: ({ row }) =>
          row.original.naFolha ? (
            <StatusBadge status="aprovado" rotulo="Na folha" />
          ) : (
            <StatusBadge status="rascunho" rotulo="Em aberto" />
          ),
      },
      {
        id: "lancamento",
        header: "No Financeiro",
        cell: ({ row }) => {
          const { lancamentoId, lancamentoNumero } = row.original;
          if (!lancamentoId) return <CelulaVazia />;

          const rotulo = lancamentoNumero ?? "Abrir lançamento";
          if (!podeVerLancamento) {
            return <span className="codigo-doc text-muted-foreground">{rotulo}</span>;
          }
          return (
            <Link
              href={`/financeiro/lancamentos/${lancamentoId}`}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <span className="codigo-doc">{rotulo}</span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </Link>
          );
        },
      },
    ];

    // "Ver parcelas" não pede permissão além da que já abre esta tela
    // (rh.adiantamentos:ver): é a mesma informação que a linha já mostra
    // (valor, saldo, situação), só detalhada por competência. Por isso a
    // coluna de ações agora aparece para todo mundo, não só quem edita/exclui.
    base.push({
      id: "acoes",
      header: "",
      meta: { alinharDireita: true, fixa: true, rotulo: "Ações" },
      cell: ({ row }) => {
        const adiantamento = row.original;
        // Editar só existe enquanto não há lançamento: todo adiantamento
        // nasce com um (fn_registrar_adiantamento), então na prática essa
        // ação nunca aparece para um registro criado depois desta trava —
        // corrigir é excluir e recriar. Excluir é mais permissivo: um
        // adiantamento limpo (lançamento pendente, ainda não pago) continua
        // podendo ser excluído; só trava na folha ou com pagamento
        // comprometido (aprovado, pago ou conciliado).
        const podeEditarLinha =
          podeEditar && !adiantamento.naFolha && adiantamento.lancamentoId === null;
        const podeExcluirLinha =
          podeExcluir &&
          !adiantamento.naFolha &&
          !adiantamento.pagamentoComprometido;
        // "Quitar saldo" pede a permissão de editar E que exista saldo em
        // aberto: sem saldo não há o que juntar, e a ação some — evita quem
        // já quitou (ou nunca teve parcela em aberto) ver um botão que só
        // devolveria erro do servidor.
        const podeQuitarLinha = podeEditar && adiantamento.saldo > 0;

        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Ações de ${adiantamento.colaboradorNome}`}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setVerParcelas(adiantamento)}>
                <Receipt />
                Ver parcelas
              </DropdownMenuItem>
              {podeQuitarLinha ? (
                <DropdownMenuItem onSelect={() => setAQuitar(adiantamento)}>
                  <Wallet />
                  Quitar saldo
                </DropdownMenuItem>
              ) : null}
              {podeEditarLinha ? (
                <DropdownMenuItem onSelect={() => abrirEdicao(adiantamento)}>
                  Editar
                </DropdownMenuItem>
              ) : null}
              {podeExcluirLinha ? (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => pedirExclusao(adiantamento)}
                >
                  Excluir
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    });

    return base;
  }, [podeEditar, podeExcluir, podeVerLancamento]);

  return (
    <>
      <DataTable
        idTabela="rh.adiantamentos"
        columns={colunas}
        data={dados}
        filtros={[
          {
            id: "busca",
            rotulo: "Busca",
            fixo: true,
            // Entra no "Limpar filtros": sem isto o botão limpa os seletores e
            // deixa o texto da busca filtrando a lista.
            temValor: busca !== "",
            onLimpar: () => setBusca(""),
            elemento: (
              <FiltroBusca
                valor={busca}
                onValorChange={setBusca}
                placeholder="Colaborador, valor, data ou mês"
              />
            ),
          },
          {
            id: "competencia",
            rotulo: "Competência",
            temValor: competencia !== "",
            onLimpar: () => setCompetencia(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(competencia)}
                onValoresChange={(valores) => setCompetencia(juntarSelecao(valores))}
                opcoes={opcoesMes}
                placeholder="Competência"
                todosRotulo="Todas as competências"
              />
            ),
          },
          {
            id: "colaborador",
            rotulo: "Colaborador",
            ocultoPorPadrao: true,
            temValor: colaboradorId !== "",
            onLimpar: () => setColaboradorId(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(colaboradorId)}
                onValoresChange={(valores) => setColaboradorId(juntarSelecao(valores))}
                opcoes={opcoes("colaborador", opcoesColaborador)}
                placeholder="Colaborador"
                todosRotulo="Todos os colaboradores"
                className="max-w-56"
              />
            ),
          },
          {
            id: "situacao",
            rotulo: "Situação",
            ocultoPorPadrao: true,
            temValor: situacao !== "",
            onLimpar: () => setSituacao(""),
            elemento: (
              <FiltroSelect
                valor={situacao}
                onValorChange={setSituacao}
                opcoes={opcoes("situacao", OPCOES_SITUACAO)}
                placeholder="Situação"
                todosRotulo="Todas as situações"
              />
            ),
          },
          {
            id: "periodo",
            rotulo: "Período do adiantamento",
            ocultoPorPadrao: true,
            temValor: dataDe !== "" || dataAte !== "",
            onLimpar: () => {
              setDataDe("");
              setDataAte("");
            },
            elemento: (
              <FiltroPeriodo
                de={dataDe}
                ate={dataAte}
                rotulo="Data"
                onPeriodoChange={(de, ate) => {
                  setDataDe(de);
                  setDataAte(ate);
                }}
              />
            ),
          },
          {
            id: "valor",
            rotulo: "Faixa de valor",
            ocultoPorPadrao: true,
            temValor: valorDe !== "" || valorAte !== "",
            onLimpar: () => {
              setValorDe("");
              setValorAte("");
            },
            elemento: (
              <FiltroValor
                de={valorDe}
                ate={valorAte}
                onValorChange={(de, ate) => {
                  setValorDe(de);
                  setValorAte(ate);
                }}
              />
            ),
          },
        ]}
        emptyState={
          <EmptyState
            className="border-none bg-transparent"
            icone={HandCoins}
            titulo="Nenhum adiantamento encontrado"
            descricao="Registre adiantamentos por colaborador e competência. Eles são descontados na folha gerencial."
            acao={
              podeCriar ? (
                <Button type="button" size="sm" onClick={abrirNovo}>
                  <Plus />
                  Novo adiantamento
                </Button>
              ) : undefined
            }
          />
        }
      />

      {podeEditar || podeCriar ? (
        <AdiantamentoFormDrawer
          formasPagamento={formasPagamento}
          aberto={drawerAberto}
          onAbertoChange={setDrawerAberto}
          colaboradores={colaboradores}
          adiantamento={emEdicao}
        />
      ) : null}

      {podeExcluir ? (
        <ConfirmDialog
          aberto={confirmarAberto}
          onAbertoChange={setConfirmarAberto}
          titulo="Excluir adiantamento"
          descricao={
            aExcluir
              ? `Excluir o adiantamento de ${aExcluir.colaboradorNome}? Essa ação não pode ser desfeita.`
              : ""
          }
          textoConfirmar="Excluir"
          variante="destrutivo"
          onConfirmar={confirmarExclusao}
        />
      ) : null}

      <AdiantamentoParcelasDialog
        adiantamento={verParcelas}
        aberto={verParcelas !== null}
        onAbertoChange={(aberto) => {
          if (!aberto) setVerParcelas(null);
        }}
        podeVerFolha={podeVerFolha}
      />

      {podeEditar && aQuitar ? (
        <QuitarSaldoDialog
          aberto={aQuitar !== null}
          onAbertoChange={(aberto) => {
            if (!aberto) setAQuitar(null);
          }}
          adiantamentoId={aQuitar.id}
          colaboradorNome={aQuitar.colaboradorNome}
          saldo={aQuitar.saldo}
        />
      ) : null}
    </>
  );
}
