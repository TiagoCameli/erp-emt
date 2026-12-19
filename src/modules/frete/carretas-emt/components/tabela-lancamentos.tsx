"use client";

import * as React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";

import { DataTable, FiltroSelect, MoneyText, FiltroSelectMulti } from "@/components/canonicos";
import { formatarBRL, formatarData } from "@/lib/formatadores";
import { CHAVE_FROTA } from "@/modules/frete/carretas-emt/calculo";
import {
  ORIGENS_LANCAMENTO,
  ROTULO_ORIGEM,
  totaisPorOrigem,
  type LancamentoCarreta,
  type OrigemLancamento,
} from "@/modules/frete/carretas-emt/lancamentos";
import { juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";

const ROTULO_STATUS: Record<string, string> = {
  pago: "Pago",
  a_pagar: "A pagar",
  aprovado: "Aprovado",
  pendente_aprovacao: "Pendente",
  rascunho: "Rascunho",
  rejeitado: "Rejeitado",
};

function situacao(l: LancamentoCarreta): string {
  if (l.origem === "diesel") return "Tanque";
  return ROTULO_STATUS[l.status] ?? l.status;
}

function placaExibida(placa: string): string {
  return placa === CHAVE_FROTA ? "Frota" : placa;
}

const COLUNAS: ColumnDef<LancamentoCarreta, unknown>[] = [
  {
    id: "data",
    header: "Data",
    accessorFn: (l) => l.data,
    size: 110,
    meta: { atomico: true },
    cell: ({ row }) => <span className="tabular-nums">{formatarData(row.original.data)}</span>,
  },
  {
    id: "origem",
    header: "Origem",
    accessorFn: (l) => ROTULO_ORIGEM[l.origem],
    size: 180,
    cell: ({ row }) => <span className="text-muted-foreground">{ROTULO_ORIGEM[row.original.origem]}</span>,
  },
  {
    id: "lancamento",
    header: "Lançamento",
    accessorFn: (l) => l.numero,
    size: 140,
    meta: { atomico: true },
    cell: ({ row }) =>
      row.original.lancamentoId ? (
        <Link href={`/financeiro/lancamentos/${row.original.lancamentoId}`} className="font-mono text-primary hover:underline">
          {row.original.numero}
        </Link>
      ) : (
        <span className="text-muted-foreground">Sem lançamento</span>
      ),
  },
  {
    id: "carreta",
    header: "Carreta",
    accessorFn: (l) => placaExibida(l.placa),
    size: 110,
    meta: { atomico: true },
    cell: ({ row }) => <span className="font-mono">{placaExibida(row.original.placa)}</span>,
  },
  { id: "fornecedor", header: "Fornecedor", accessorFn: (l) => l.fornecedor, size: 200 },
  {
    // A busca procura aqui: descrição, fornecedor e número do lançamento juntos.
    id: "busca",
    header: "Descrição",
    accessorFn: (l) => `${l.descricao} ${l.fornecedor} ${l.numero}`,
    size: 320,
    meta: { celular: "titulo" },
    cell: ({ row }) =>
      row.original.origem === "diesel" ? (
        <span>{`${(row.original.litros ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} L${row.original.descricao ? `, ${row.original.descricao}` : ""}`}</span>
      ) : (
        <span>{row.original.descricao}</span>
      ),
  },
  { id: "categoria", header: "Categoria", accessorFn: (l) => l.categoria, size: 200 },
  {
    id: "grupo",
    header: "Entra em",
    accessorFn: (l) => l.grupo,
    size: 170,
    cell: ({ row }) => <span className="text-muted-foreground">{row.original.grupo}</span>,
  },
  { id: "situacao", header: "Situação", accessorFn: situacao, size: 110 },
  {
    id: "valor",
    header: "Valor",
    accessorFn: (l) => l.valor,
    size: 140,
    meta: { alinharDireita: true, atomico: true, celular: "valor" },
    cell: ({ row }) => <MoneyText valor={row.original.valor} />,
  },
];

/**
 * Cada gasto, parcela e abastecimento que o relatório soma no recorte da aba. A busca e o filtro
 * de origem só escolhem o que mostrar; o rodapé soma o que está na tela.
 */
export function TabelaLancamentosCarretas({ linhas }: { linhas: LancamentoCarreta[] }) {
  const [origem, setOrigem] = React.useState("");
  const visiveis = React.useMemo(() => (origem ? linhas.filter((l) => selecaoMulti(origem).includes(l.origem)) : linhas), [linhas, origem]);
  const totais = React.useMemo(() => totaisPorOrigem(visiveis), [visiveis]);
  const total = Math.round((totais.gasto + totais.parcela + totais.diesel) * 100) / 100;

  return (
    <DataTable
      idTabela="frete.carretas-emt.lancamentos"
      columns={COLUNAS}
      data={visiveis}
      idDaLinha={(l) => l.chave}
      searchKey="busca"
      searchPlaceholder="Buscar por descrição, fornecedor ou número"
      toolbar={
        <FiltroSelectMulti
          valores={selecaoMulti(origem)}
          onValoresChange={(valores) => setOrigem(juntarSelecao(valores))}
          opcoes={ORIGENS_LANCAMENTO.map((o) => ({ valor: o, rotulo: ROTULO_ORIGEM[o] }))}
          todosRotulo="Todas as origens"
        />
      }
      rodape={{
        data: <span className="font-semibold">Total</span>,
        busca: (
          <span className="text-detalhe text-muted-foreground">
            {`Gastos ${formatarBRL(totais.gasto)}, parcelas ${formatarBRL(totais.parcela)}, diesel ${formatarBRL(totais.diesel)}`}
          </span>
        ),
        valor: <MoneyText valor={total} className="font-semibold" />,
      }}
      emptyState={<p className="py-2 text-detalhe text-muted-foreground">Nada entrou no relatório neste recorte</p>}
    />
  );
}
