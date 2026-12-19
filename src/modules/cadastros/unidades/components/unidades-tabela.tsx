"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal, Ruler } from "lucide-react";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { toast } from "@/components/canonicos/toast";

import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroSelect,
  FiltroSelectMulti,
  StatusBadge,
} from "@/components/canonicos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { alternarAtivo, excluir } from "@/modules/cadastros/unidades/actions";
import type { UnidadeLista } from "@/modules/cadastros/unidades/queries";
import {
  ROTULO_TIPO_UNIDADE,
  TIPOS_UNIDADE,
} from "@/modules/cadastros/unidades/schemas";
import { filtrarFacetado, juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { facetaAtivo } from "@/modules/cadastros/_shared/faceta-ativo";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";

type FiltroStatus = "ativos" | "inativos" | "todos";

/** Opções explícitas do filtro; "todos" é o valor vazio do FiltroSelect. */
const OPCOES_STATUS = [
  { valor: "ativos", rotulo: "Ativos" },
  { valor: "inativos", rotulo: "Inativos" },
];

const OPCOES_TIPO = TIPOS_UNIDADE.map((tipo) => ({
  valor: tipo,
  rotulo: ROTULO_TIPO_UNIDADE[tipo],
}));

export interface UnidadesTabelaProps {
  unidades: UnidadeLista[];
  podeEditar: boolean;
  podeExcluir: boolean;
  /** Abre o drawer de edição com a unidade da linha. */
  onEditar: (unidade: UnidadeLista) => void;
}

/**
 * Listagem de unidades de medida com busca por nome, filtros de status e tipo
 * e ações por linha: editar, ativar/desativar e excluir (com motivo).
 *
 * A página carrega o catálogo inteiro, então filtrar em memória está correto.
 */
export function UnidadesTabela({
  unidades,
  podeEditar,
  podeExcluir,
  onEditar,
}: UnidadesTabelaProps) {
  const [busca, setBusca] = useFiltroSessao("busca", "");
  const [status, setStatus] = useFiltroSessao<FiltroStatus>("status", "ativos", ["ativos", "inativos", "todos"]);
  const [tipo, setTipo] = useFiltroSessao("tipo", "");
  const [excluindo, setExcluindo] = React.useState<UnidadeLista | null>(null);

  // Facetado: cada filtro só oferece o que existe na lista filtrada pelos
  // outros (ver `_shared/filtros-facetados`).
  const { linhas: filtradas, opcoes } = React.useMemo(() => {
    return filtrarFacetado(
      unidades,
      {
        status: facetaAtivo<UnidadeLista>(status),
        tipo: { selecionados: selecaoMulti(tipo), chave: (unidade) => unidade.tipo },
      },
      [(unidade) => casaBusca(textoPesquisavel(unidade.nome, unidade.sigla, unidade.tipo), busca)],
    );
  }, [unidades, busca, status, tipo]);

  async function aoAlternarAtivo(unidade: UnidadeLista) {
    const resultado = await alternarAtivo(unidade.id, !unidade.ativo);
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success(unidade.ativo ? "Unidade desativada" : "Unidade reativada");
  }

  async function aoConfirmarExclusao(motivo?: string) {
    if (!excluindo) return;
    const resultado = await excluir(excluindo.id, motivo ?? "");
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success("Unidade excluída");
    setExcluindo(null);
  }

  const colunas = React.useMemo<ColumnDef<UnidadeLista, unknown>[]>(() => {
    const base: ColumnDef<UnidadeLista, unknown>[] = [
      {
        accessorKey: "sigla",
        header: "Sigla",
        size: 100,
        cell: ({ row }) => (
          <span className="codigo-doc font-medium">{row.original.sigla}</span>
        ),
      },
      {
        accessorKey: "nome",
        header: "Nome",
        size: 320,
        cell: ({ row }) => (
          <span className="font-medium">{row.original.nome}</span>
        ),
      },
      {
        accessorKey: "tipo",
        header: "Tipo",
        size: 160,
        cell: ({ row }) => (
          <Badge variant="outline">
            {ROTULO_TIPO_UNIDADE[row.original.tipo]}
          </Badge>
        ),
      },
      {
        accessorKey: "ativo",
        header: "Status",
        size: 110,
        cell: ({ row }) =>
          row.original.ativo ? (
            <StatusBadge status="aprovado" rotulo="Ativo" />
          ) : (
            <StatusBadge status="rascunho" rotulo="Inativo" />
          ),
      },
    ];

    if (!podeEditar && !podeExcluir) return base;

    base.push({
      id: "acoes",
      header: "",
      size: 60,
      meta: { alinharDireita: true, fixa: true, rotulo: "Ações" },
      cell: ({ row }) => {
        const unidade = row.original;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Ações da unidade"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {podeEditar ? (
                <>
                  <DropdownMenuItem onSelect={() => onEditar(unidade)}>
                    Editar
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      void aoAlternarAtivo(unidade);
                    }}
                  >
                    {unidade.ativo ? "Desativar" : "Reativar"}
                  </DropdownMenuItem>
                </>
              ) : null}
              {podeExcluir ? (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setExcluindo(unidade)}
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
  }, [podeEditar, podeExcluir, onEditar]);

  return (
    <>
      <DataTable
        idTabela="cadastros.unidades"
        columns={colunas}
        data={filtradas}
        filtros={[
          {
            id: "busca",
            rotulo: "Busca por nome",
            fixo: true,
            // Entra no "Limpar filtros": sem isto o botão limpa os seletores e
            // deixa o texto da busca filtrando a lista.
            temValor: busca !== "",
            onLimpar: () => setBusca(""),
            elemento: (
              <FiltroBusca
                valor={busca}
                onValorChange={setBusca}
                placeholder="Buscar por nome"
              />
            ),
          },
          {
            id: "status",
            rotulo: "Status",
            temValor: status !== "ativos",
            onLimpar: () => setStatus("ativos"),
            elemento: (
              <FiltroSelect
                valor={status === "todos" ? "" : status}
                onValorChange={(valor) =>
                  setStatus(valor === "" ? "todos" : (valor as FiltroStatus))
                }
                opcoes={opcoes("status", OPCOES_STATUS)}
                placeholder="Status"
                todosRotulo="Todos"
              />
            ),
          },
          {
            id: "tipo",
            rotulo: "Tipo",
            ocultoPorPadrao: true,
            temValor: tipo !== "",
            onLimpar: () => setTipo(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(tipo)}
                onValoresChange={(valores) => setTipo(juntarSelecao(valores))}
                opcoes={opcoes("tipo", OPCOES_TIPO)}
                placeholder="Tipo"
                todosRotulo="Todos os tipos"
              />
            ),
          },
        ]}
        emptyState={
          <EmptyState
            icone={Ruler}
            titulo="Nenhuma unidade encontrada"
            descricao="Ajuste os filtros ou cadastre uma nova unidade de medida"
            className="border-none bg-transparent"
          />
        }
      />

      <ConfirmDialog
        aberto={excluindo !== null}
        onAbertoChange={(aberto) => {
          if (!aberto) setExcluindo(null);
        }}
        titulo="Excluir unidade de medida"
        descricao={
          excluindo
            ? `A unidade ${excluindo.sigla} vai para a lixeira. Você pode restaurá-la depois.`
            : ""
        }
        textoConfirmar="Excluir unidade"
        variante="destrutivo"
        exigeMotivo
        onConfirmar={aoConfirmarExclusao}
      />
    </>
  );
}
