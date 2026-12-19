"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal, Plus, Wallet } from "lucide-react";

import {
  colunaNumero,
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroSelect,
  FiltroSelectMulti,
  StatusBadge,
} from "@/components/canonicos";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  CAMINHO_DO_PAGAMENTO,
  ROTULO_TIPO_FORMA,
  TIPOS_FORMA_PAGAMENTO,
} from "@/modules/_shared/forma-pagamento";
import type { FormaLista } from "@/modules/cadastros/formas-pagamento/queries";
import { FormaFormDrawer } from "./forma-form-drawer";
import { filtrarFacetado, juntarSelecao, selecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { facetaAtivo } from "@/modules/cadastros/_shared/faceta-ativo";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";

type FiltroStatus = "ativos" | "inativos" | "todos";

const OPCOES_STATUS = [
  { valor: "ativos", rotulo: "Ativos" },
  { valor: "inativos", rotulo: "Inativos" },
];

const OPCOES_TIPO = TIPOS_FORMA_PAGAMENTO.map((tipo) => ({
  valor: tipo,
  rotulo: ROTULO_TIPO_FORMA[tipo],
}));

/** Separar o que já roda do que nunca rodou é o que decide a desativação. */
const OPCOES_USO = [
  { valor: "usadas", rotulo: "Usadas em ordens" },
  { valor: "sem-uso", rotulo: "Nunca usadas" },
];

export interface FormasTabelaProps {
  formas: FormaLista[];
  podeCriar: boolean;
  podeEditar: boolean;
}

/**
 * Listagem das formas de pagamento com o TIPO em destaque, porque é o tipo que
 * decide o caminho do pagamento: bancário e cheque passam pela aprovação,
 * dinheiro vai direto para Pagamentos e cartão de crédito nasce quitado.
 *
 * Não tem excluir: forma usada em OC ou lançamento fica no histórico. O que
 * existe é desativar, que só a tira das opções de novos documentos.
 */
export function FormasTabela({
  formas,
  podeCriar,
  podeEditar,
}: FormasTabelaProps) {
  const [busca, setBusca] = useFiltroSessao("busca", "");
  const [status, setStatus] = useFiltroSessao<FiltroStatus>("status", "ativos", ["ativos", "inativos", "todos"]);
  const [tipo, setTipo] = useFiltroSessao("tipo", "");
  const [uso, setUso] = useFiltroSessao("uso", "");

  const [drawerAberto, setDrawerAberto] = React.useState(false);
  const [emEdicao, setEmEdicao] = React.useState<FormaLista | null>(null);

  function abrirNova() {
    setEmEdicao(null);
    setDrawerAberto(true);
  }

  function abrirEdicao(forma: FormaLista) {
    setEmEdicao(forma);
    setDrawerAberto(true);
  }

  // Facetado: cada filtro só oferece o que existe na lista filtrada pelos
  // outros (ver `_shared/filtros-facetados`).
  const { linhas: filtradas, opcoes } = React.useMemo(() => {
    return filtrarFacetado(
      formas,
      {
        status: facetaAtivo<FormaLista>(status),
        tipo: { selecionados: selecaoMulti(tipo), chave: (forma) => forma.tipo },
        uso: {
          selecionados: selecao(uso),
          casa: (forma, valor) =>
            valor === "usadas"
              ? forma.usoEmOrdens > 0
              : valor === "sem-uso"
                ? forma.usoEmOrdens === 0
                : true,
        },
      },
      [(forma) => casaBusca(textoPesquisavel(forma.nome, forma.tipo), busca)],
    );
  }, [formas, busca, status, tipo, uso]);

  const colunas = React.useMemo<ColumnDef<FormaLista, unknown>[]>(() => {
    const base: ColumnDef<FormaLista, unknown>[] = [
      {
        accessorKey: "nome",
        header: "Forma",
        size: 220,
        cell: ({ row }) => (
          <span className="font-medium">{row.original.nome}</span>
        ),
      },
      {
        accessorKey: "tipo",
        header: "Tipo",
        size: 170,
        meta: { naoTruncar: true },
        cell: ({ row }) => (
          <span>{ROTULO_TIPO_FORMA[row.original.tipo]}</span>
        ),
      },
      {
        id: "caminho",
        header: "O que acontece no pagamento",
        size: 380,
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {CAMINHO_DO_PAGAMENTO[row.original.tipo]}
          </span>
        ),
      },
      // Contagem: direita e tabular-nums vêm do helper canônico. Secundária,
      // porque uso serve para decidir desativação, não no dia a dia. 120 porque
      // "Em ordens" não cabe nos 110 do helper e o cabeçalho truncava.
      colunaNumero<FormaLista>("usoEmOrdens", "Em ordens", {
        size: 120,
        meta: { ocultaPorPadrao: true },
      }),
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

    if (!podeEditar) return base;

    base.push({
      id: "acoes",
      header: "",
      size: 60,
      meta: { alinharDireita: true, fixa: true, rotulo: "Ações" },
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Ações da forma de pagamento"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => abrirEdicao(row.original)}>
              Editar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    });

    return base;
  }, [podeEditar]);

  return (
    <>
      <DataTable
        idTabela="cadastros.formas-pagamento"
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
          {
            id: "uso",
            rotulo: "Uso em ordens",
            ocultoPorPadrao: true,
            temValor: uso !== "",
            onLimpar: () => setUso(""),
            elemento: (
              <FiltroSelect
                valor={uso}
                onValorChange={setUso}
                opcoes={opcoes("uso", OPCOES_USO)}
                placeholder="Uso"
                todosRotulo="Usadas e não usadas"
              />
            ),
          },
        ]}
        toolbar={
          podeCriar ? (
            <Button type="button" size="sm" onClick={abrirNova}>
              <Plus />
              Nova forma
            </Button>
          ) : undefined
        }
        emptyState={
          <EmptyState
            icone={Wallet}
            titulo="Nenhuma forma de pagamento encontrada"
            descricao="Ajuste os filtros ou cadastre uma nova forma de pagamento"
            className="border-none bg-transparent"
            acao={
              podeCriar ? (
                <Button type="button" size="sm" onClick={abrirNova}>
                  <Plus />
                  Nova forma
                </Button>
              ) : undefined
            }
          />
        }
      />

      {podeCriar || podeEditar ? (
        <FormaFormDrawer
          key={emEdicao?.id ?? "nova"}
          aberto={drawerAberto}
          onAbertoChange={setDrawerAberto}
          forma={emEdicao}
        />
      ) : null}
    </>
  );
}
