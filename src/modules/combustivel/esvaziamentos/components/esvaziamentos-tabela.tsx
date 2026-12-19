"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DropletOff, RotateCcw, Trash2 } from "lucide-react";

import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroSelectMulti,
  MoneyText,
  StatusBadge,
} from "@/components/canonicos";
import { toast } from "@/components/canonicos/toast";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { dataLocalISO } from "@/lib/formatadores";
import { filtrarFacetado, juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { formatarDataHoraRioBranco, formatarLitros } from "@/modules/combustivel/_shared/rotulos";
import { excluirEsvaziamento, restaurarEsvaziamento } from "@/modules/combustivel/esvaziamentos/actions";
import type { EsvaziamentoLinha } from "@/modules/combustivel/esvaziamentos/queries";

/** Colunas da lista. Exportadas para o teste desenhar célula por célula. */
export const colunas: ColumnDef<EsvaziamentoLinha, unknown>[] = [
  {
    accessorKey: "dataHora",
    header: "Data",
    size: 140,
    meta: { atomico: true },
    cell: ({ row }) => (
      <span className="flex items-center gap-2">
        <span className="tabular-nums">{formatarDataHoraRioBranco(row.original.dataHora)}</span>
        {row.original.excluidoEm ? <StatusBadge status="cancelado" rotulo="Excluído" /> : null}
      </span>
    ),
  },
  {
    accessorKey: "tanqueNome",
    header: "Tanque",
    size: 220,
    meta: { celular: "titulo" },
    cell: ({ row }) => <span className="font-medium">{row.original.tanqueNome}</span>,
  },
  {
    accessorKey: "litros",
    header: "Litros",
    size: 130,
    meta: { alinharDireita: true, atomico: true },
    cell: ({ row }) => <span className="tabular-nums">{formatarLitros(row.original.litros)}</span>,
  },
  {
    accessorKey: "motivo",
    header: "Motivo",
    size: 360,
    cell: ({ row }) => <span className="truncate">{row.original.motivo}</span>,
  },
  {
    accessorKey: "valorPerda",
    header: "Valor da perda",
    size: 140,
    meta: { alinharDireita: true, atomico: true },
    cell: ({ row }) => <MoneyText valor={row.original.valorPerda} />,
  },
];

export interface EsvaziamentosTabelaProps {
  esvaziamentos: EsvaziamentoLinha[];
  /** Tanques da EMT (inclusive inativos), para o filtro. */
  tanquesFiltro: { id: string; nome: string }[];
  podeExcluir: boolean;
  /** `administracao.lixeira`/editar e excluir do recurso: mostra os excluídos e o "Restaurar". */
  podeRestaurar?: boolean;
}

/**
 * Esvaziamentos. Sem edição: só exclusão com motivo, e quem pode restaurar liga
 * "Mostrar excluídos" e tira da lixeira (Lixeira da origem).
 */
export function EsvaziamentosTabela({
  esvaziamentos,
  tanquesFiltro,
  podeExcluir,
  podeRestaurar = false,
}: EsvaziamentosTabelaProps) {
  const [busca, setBusca] = useFiltroSessao("busca", "");
  const [excluidos, setExcluidos] = useFiltroSessao<"" | "1">("excluidos", "", ["", "1"]);
  const mostrarExcluidos = podeRestaurar && excluidos === "1";
  const [tanque, setTanque] = useFiltroSessao("tanque", "");
  const [excluindo, setExcluindo] = React.useState<EsvaziamentoLinha | null>(null);

  // Facetado: o tanque só oferece o que existe na lista filtrada pelos outros
  // (ver `_shared/filtros-facetados`).
  const { linhas: filtrados, opcoes } = React.useMemo(() => {
    return filtrarFacetado(
      esvaziamentos,
      { tanque: { selecionados: selecaoMulti(tanque), chave: (e) => e.tanqueId } },
      [
        (e) => !e.excluidoEm || mostrarExcluidos,
        // Busca universal (src/lib/busca.ts): tudo o que a linha carrega.
        (e) =>
          casaBusca(
            textoPesquisavel(
              e.tanqueNome,
              e.motivo,
              e.litros,
              { valor: e.valorPerda },
              { data: dataLocalISO(e.dataHora) },
            ),
            busca,
          ),
      ],
    );
  }, [esvaziamentos, busca, tanque, mostrarExcluidos]);

  async function aoConfirmarExclusao(motivo?: string) {
    if (!excluindo) return;
    const resultado = await excluirEsvaziamento(excluindo.id, motivo ?? "");
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success("Esvaziamento excluído");
    setExcluindo(null);
  }

  async function aoRestaurar(esvaziamento: EsvaziamentoLinha) {
    const resultado = await restaurarEsvaziamento(esvaziamento.id);
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success("Esvaziamento restaurado");
  }

  return (
    <>
      <DataTable
        idTabela="combustivel.esvaziamentos"
        columns={colunas}
        data={filtrados}
        filtros={[
          {
            id: "busca",
            rotulo: "Busca",
            fixo: true,
            temValor: busca !== "",
            onLimpar: () => setBusca(""),
            elemento: <FiltroBusca valor={busca} onValorChange={setBusca} placeholder="Tanque, motivo, litros, valor ou data" />,
          },
          {
            id: "tanque",
            rotulo: "Tanque",
            temValor: tanque !== "",
            onLimpar: () => setTanque(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(tanque)}
                onValoresChange={(valores) => setTanque(juntarSelecao(valores))}
                opcoes={opcoes("tanque", tanquesFiltro.map((t) => ({ valor: t.id, rotulo: t.nome })))}
                placeholder="Tanque"
                todosRotulo="Todos os tanques"
              />
            ),
          },
          ...(podeRestaurar
            ? [
                {
                  id: "excluidos",
                  rotulo: "Mostrar excluídos",
                  fixo: true,
                  temValor: mostrarExcluidos,
                  onLimpar: () => setExcluidos(""),
                  elemento: (
                    <div className="flex items-center gap-2">
                      <Switch
                        id="esvaziamentos-mostrar-excluidos"
                        checked={mostrarExcluidos}
                        onCheckedChange={(marcado) => setExcluidos(marcado ? "1" : "")}
                      />
                      <Label htmlFor="esvaziamentos-mostrar-excluidos" className="text-detalhe text-muted-foreground">
                        Mostrar excluídos
                      </Label>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
        acoesLinha={
          podeExcluir || podeRestaurar
            ? (esvaziamento) =>
                esvaziamento.excluidoEm ? (
                  podeRestaurar ? (
                    <DropdownMenuItem onSelect={() => void aoRestaurar(esvaziamento)}>
                      <RotateCcw />
                      Restaurar esvaziamento
                    </DropdownMenuItem>
                  ) : null
                ) : podeExcluir ? (
                  <DropdownMenuItem variant="destructive" onSelect={() => setExcluindo(esvaziamento)}>
                    <Trash2 />
                    Excluir esvaziamento
                  </DropdownMenuItem>
                ) : null
            : undefined
        }
        emptyState={
          <EmptyState
            icone={DropletOff}
            titulo={esvaziamentos.length === 0 ? "Nenhum esvaziamento registrado" : "Nenhum esvaziamento encontrado"}
            descricao={
              esvaziamentos.length === 0
                ? "Registre aqui o combustível descartado ou retirado de um tanque da EMT"
                : "Ajuste a busca ou o tanque"
            }
            className="border-none bg-transparent"
          />
        }
      />

      <ConfirmDialog
        aberto={excluindo !== null}
        onAbertoChange={(aberto) => {
          if (!aberto) setExcluindo(null);
        }}
        titulo="Excluir esvaziamento"
        descricao={
          excluindo
            ? `O esvaziamento de ${formatarLitros(excluindo.litros)} do tanque ${excluindo.tanqueNome} vai para a lixeira, e os litros voltam para o nível do tanque.`
            : ""
        }
        textoConfirmar="Excluir esvaziamento"
        variante="destrutivo"
        exigeMotivo
        onConfirmar={aoConfirmarExclusao}
      />
    </>
  );
}
