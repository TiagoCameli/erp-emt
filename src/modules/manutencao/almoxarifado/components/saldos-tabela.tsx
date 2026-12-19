"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Boxes } from "lucide-react";

import {
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroSelectMulti,
  GradeKpis,
  KPICard,
  MoneyText,
  StatusBadge,
  CelulaVazia,
} from "@/components/canonicos";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { formatarQuantidade } from "@/lib/formatadores";
import {
  abaixoDoMinimo,
  formatarPreco,
  resumirSaldos,
  valorEmEstoque,
} from "@/modules/manutencao/almoxarifado/calculo";
import { filtrarFacetado, juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import type { Opcao, SaldoLinha } from "@/modules/manutencao/almoxarifado/queries";

type FiltroSituacao = "todos" | "com_saldo" | "zerados" | "abaixo";

const SITUACOES: readonly FiltroSituacao[] = ["todos", "com_saldo", "zerados", "abaixo"];

const OPCOES_SITUACAO = [
  { valor: "com_saldo", rotulo: "Só com saldo" },
  { valor: "zerados", rotulo: "Zerados" },
  { valor: "abaixo", rotulo: "Abaixo do mínimo" },
];

interface LinhaTabela extends SaldoLinha {
  valorEmEstoque: number;
  abaixo: boolean;
}

/** Busca universal (src/lib/busca.ts): tudo o que a linha carrega. */
function casaBuscaSaldo(linha: LinhaTabela, busca: string): boolean {
  return casaBusca(
    textoPesquisavel(
      linha.insumoNome,
      linha.unidade,
      linha.depositoNome,
      linha.saldo,
      linha.estoqueMinimo,
      linha.abaixo ? "abaixo do minimo" : linha.saldo > 0 ? "em estoque" : "zerado",
      { valor: linha.custoMedio },
      { valor: linha.valorEmEstoque },
    ),
    busca,
  );
}

export interface SaldosTabelaProps {
  saldos: SaldoLinha[];
  depositos: Opcao[];
}

/**
 * Saldo por depósito × peça. O saldo e o custo médio vêm do gatilho do banco
 * (`almoxarifado_saldos`); aqui só se multiplica para o valor em estoque e se
 * compara com o mínimo da peça.
 *
 * Os cartões do topo seguem o depósito e a busca, mas NÃO o filtro de situação:
 * com "Só com saldo" ligado, "Zerados" continuaria dizendo quantos existem, em
 * vez de cair para zero e parecer que não há nenhum.
 */
export function SaldosTabela({ saldos, depositos }: SaldosTabelaProps) {
  const [busca, setBusca] = useFiltroSessao("busca", "");
  const [deposito, setDeposito] = useFiltroSessao("deposito", "");
  // Marcação múltipla: as situações ficam juntas por vírgula na sessão. O
  // "todos" que uma sessão antiga tenha guardado vira "nenhuma marcada".
  const [situacaoSalva, setSituacao] = useFiltroSessao("situacao", "");
  const situacoes = selecaoMulti(situacaoSalva).filter(
    (valor): valor is FiltroSituacao =>
      valor !== "todos" && (SITUACOES as readonly string[]).includes(valor),
  );
  const situacao = juntarSelecao(situacoes);

  const linhas = React.useMemo<LinhaTabela[]>(
    () =>
      saldos.map((linha) => ({
        ...linha,
        valorEmEstoque: valorEmEstoque(linha.saldo, linha.custoMedio),
        abaixo: abaixoDoMinimo(linha.saldo, linha.estoqueMinimo),
      })),
    [saldos],
  );

  const doRecorte = React.useMemo(() => {
    return linhas.filter((linha) => {
      if (deposito && !selecaoMulti(deposito).includes(linha.depositoId)) return false;
      return casaBuscaSaldo(linha, busca);
    });
  }, [linhas, busca, deposito]);

  // Facetado: depósito e situação só oferecem o que existe na lista filtrada
  // pelos outros (ver `_shared/filtros-facetados`). Os cartões seguem em
  // `doRecorte`, sem a situação.
  const { linhas: filtradas, opcoes } = React.useMemo(() => {
    return filtrarFacetado(
      linhas,
      {
        deposito: { selecionados: selecaoMulti(deposito), chave: (linha) => linha.depositoId },
        situacao: {
          selecionados: selecaoMulti(situacao),
          casa: (linha, valor) => {
            if (valor === "com_saldo") return linha.saldo > 0;
            if (valor === "zerados") return linha.saldo <= 0;
            if (valor === "abaixo") return linha.abaixo;
            return true;
          },
        },
      },
      [(linha) => casaBuscaSaldo(linha, busca)],
    );
  }, [linhas, busca, deposito, situacao]);

  const resumo = React.useMemo(() => resumirSaldos(doRecorte), [doRecorte]);

  const colunas = React.useMemo<ColumnDef<LinhaTabela, unknown>[]>(
    () => [
      {
        accessorKey: "insumoNome",
        header: "Peça",
        size: 360,
        cell: ({ row }) => (
          <span className="font-medium">
            {row.original.insumoNome}
            {row.original.unidade ? (
              <span className="ml-1 text-muted-foreground">({row.original.unidade})</span>
            ) : null}
          </span>
        ),
      },
      {
        accessorKey: "depositoNome",
        header: "Depósito",
        size: 200,
      },
      {
        accessorKey: "saldo",
        header: "Saldo",
        size: 120,
        meta: { alinharDireita: true, atomico: true },
        cell: ({ row }) => (
          <span className="tabular-nums">{formatarQuantidade(row.original.saldo)}</span>
        ),
      },
      {
        accessorKey: "custoMedio",
        header: "Custo médio",
        size: 140,
        meta: { alinharDireita: true, atomico: true },
        cell: ({ row }) => (
          <span className="tabular-nums">{formatarPreco(row.original.custoMedio)}</span>
        ),
      },
      {
        accessorKey: "valorEmEstoque",
        header: "Valor em estoque",
        size: 150,
        meta: { alinharDireita: true, atomico: true },
        cell: ({ row }) => <MoneyText valor={row.original.valorEmEstoque} />,
      },
      {
        accessorKey: "estoqueMinimo",
        header: "Estoque mínimo",
        size: 130,
        meta: { alinharDireita: true, atomico: true },
        cell: ({ row }) =>
          row.original.estoqueMinimo === null ? (
            <CelulaVazia />
          ) : (
            <span className="tabular-nums">
              {formatarQuantidade(row.original.estoqueMinimo)}
            </span>
          ),
      },
      {
        id: "situacao",
        header: "Situação",
        size: 150,
        accessorFn: (linha) => (linha.abaixo ? 0 : linha.saldo > 0 ? 2 : 1),
        cell: ({ row }) => {
          if (row.original.abaixo) {
            return <StatusBadge status="rejeitado" rotulo="Abaixo do mínimo" />;
          }
          if (row.original.saldo <= 0) {
            return <StatusBadge status="rascunho" rotulo="Zerado" />;
          }
          // Sem selo verde: o verde de status é "aprovado", e saldo não passa por aprovação.
          return <span className="text-detalhe text-muted-foreground">Em estoque</span>;
        },
      },
    ],
    [],
  );

  return (
    <div className="flex flex-col gap-4">
      <GradeKpis id="manutencao.almoxarifado.resumo" titulo="Resumo do estoque">
        <KPICard titulo="Itens com saldo" valor={resumo.comSaldo} />
        <KPICard titulo="Zerados" valor={resumo.zerados} />
        <KPICard
          titulo="Abaixo do mínimo"
          valor={resumo.abaixoDoMinimo}
          detalhe="Saldo menor que o estoque mínimo da peça"
        />
        <KPICard titulo="Valor em estoque" valor={<MoneyText valor={resumo.valorEmEstoque} />} />
      </GradeKpis>

      <DataTable
        idTabela="manutencao.almoxarifado.saldos"
        columns={colunas}
        data={filtradas}
        filtros={[
          {
            id: "busca",
            rotulo: "Busca",
            fixo: true,
            temValor: busca !== "",
            onLimpar: () => setBusca(""),
            elemento: (
              <FiltroBusca
                valor={busca}
                onValorChange={setBusca}
                placeholder="Peça, depósito, saldo ou valor"
              />
            ),
          },
          {
            id: "deposito",
            rotulo: "Depósito",
            temValor: deposito !== "",
            onLimpar: () => setDeposito(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(deposito)}
                onValoresChange={(valores) => setDeposito(juntarSelecao(valores))}
                opcoes={opcoes("deposito", depositos.map((d) => ({ valor: d.id, rotulo: d.nome })))}
                placeholder="Depósito"
                todosRotulo="Todos os depósitos"
              />
            ),
          },
          {
            id: "situacao",
            rotulo: "Saldo",
            temValor: situacoes.length > 0,
            onLimpar: () => setSituacao(""),
            elemento: (
              <FiltroSelectMulti
                valores={situacoes}
                onValoresChange={(valores) => setSituacao(juntarSelecao(valores))}
                opcoes={opcoes("situacao", OPCOES_SITUACAO)}
                placeholder="Saldo"
                todosRotulo="Com e sem saldo"
              />
            ),
          },
        ]}
        emptyState={
          <EmptyState
            icone={Boxes}
            titulo={saldos.length === 0 ? "Nenhuma peça no almoxarifado" : "Nenhum saldo encontrado"}
            descricao={
              saldos.length === 0
                ? "O saldo aparece aqui depois da primeira entrada por nota fiscal"
                : "Ajuste os filtros para ver outras peças"
            }
            className="border-none bg-transparent"
          />
        }
      />
    </div>
  );
}
