"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ClipboardList, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "@/components/canonicos/toast";

import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroPeriodo,
  FiltroSelectMulti,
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
import { filtrarFacetado, juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import type { AnexoDoDocumento } from "@/modules/_shared/anexos/queries";
import { removerOcorrencia } from "@/modules/rh/ocorrencias/actions";
import type { OcorrenciaLista } from "@/modules/rh/ocorrencias/queries";
import {
  ROTULO_TIPO_OCORRENCIA,
  TIPOS_OCORRENCIA,
  type TipoOcorrencia,
} from "@/modules/rh/ocorrencias/schemas";
import type { ColaboradorOpcao } from "@/modules/rh/_shared/queries";
import { OcorrenciaFormDrawer } from "./ocorrencia-form-drawer";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";

export interface OcorrenciasTabelaProps {
  ocorrencias: OcorrenciaLista[];
  colaboradores: ColaboradorOpcao[];
  podeCriar: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
  /** Anexos por ocorrência, pré-carregados no server, chaveados por id. */
  anexosPorRegistro: Record<string, AnexoDoDocumento[]>;
}

/** Status do badge por tipo de ocorrência (texto sempre vem do rótulo). */
const TIPO_STATUS: Record<
  TipoOcorrencia,
  "rejeitado" | "pendente_aprovacao" | "aprovado" | "rascunho"
> = {
  advertencia: "pendente_aprovacao",
  suspensao: "rejeitado",
  atestado: "rascunho",
  acidente: "rejeitado",
  elogio: "aprovado",
  outro: "rascunho",
};

const OPCOES_TIPO = TIPOS_OCORRENCIA.map((tipo) => ({
  valor: tipo,
  rotulo: ROTULO_TIPO_OCORRENCIA[tipo],
}));

/**
 * Listagem de ausências e ocorrências: busca por colaborador, filtro por tipo,
 * criação, edição e exclusão no drawer.
 */
export function OcorrenciasTabela({
  ocorrencias,
  colaboradores,
  podeCriar,
  podeEditar,
  podeExcluir,
  anexosPorRegistro,
}: OcorrenciasTabelaProps) {
  const [busca, setBusca] = useFiltroSessao("busca", "");
  const [tipo, setTipo] = useFiltroSessao("tipo", "");
  const [colaboradorId, setColaboradorId] = useFiltroSessao("colaboradorId", "");
  const [dataDe, setDataDe] = useFiltroSessao("dataDe", "");
  const [dataAte, setDataAte] = useFiltroSessao("dataAte", "");

  const [drawerAberto, setDrawerAberto] = React.useState(false);
  const [emEdicao, setEmEdicao] = React.useState<OcorrenciaLista | null>(null);

  const [confirmarAberto, setConfirmarAberto] = React.useState(false);
  const [aExcluir, setAExcluir] = React.useState<OcorrenciaLista | null>(null);

  function abrirNovo() {
    setEmEdicao(null);
    setDrawerAberto(true);
  }

  function abrirEdicao(registro: OcorrenciaLista) {
    setEmEdicao(registro);
    setDrawerAberto(true);
  }

  function pedirExclusao(registro: OcorrenciaLista) {
    setAExcluir(registro);
    setConfirmarAberto(true);
  }

  async function confirmarExclusao() {
    if (!aExcluir) return;
    const resultado = await removerOcorrencia(aExcluir.id);
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success("Ocorrência excluída");
  }

  const opcoesColaborador = React.useMemo(
    () =>
      colaboradores.map((colaborador) => ({
        valor: colaborador.id,
        rotulo: colaborador.nome,
      })),
    [colaboradores],
  );

  // Filtro em memória: a tela carrega todas as ocorrências (sem paginação
  // server-side), então o total exibido continua sendo o total real. Facetado:
  // tipo e colaborador só oferecem o que existe na lista filtrada pelos outros
  // (ver `_shared/filtros-facetados`).
  const { linhas: dados, opcoes } = React.useMemo(() => {
    return filtrarFacetado(
      ocorrencias,
      {
        tipo: { selecionados: selecaoMulti(tipo), chave: (item) => item.tipo },
        colaborador: {
          selecionados: selecaoMulti(colaboradorId),
          chave: (item) => item.colaboradorId,
        },
      },
      [
        // Atestado com período (data a dataFim) entra se qualquer parte dele cai
        // dentro da janela pedida: cortar pelo início esconderia o atestado que
        // começou no mês passado e ainda cobre o dia procurado.
        (item) => {
          const inicio = item.data;
          const fim = item.dataFim ?? item.data;
          if (dataDe !== "" && fim < dataDe) return false;
          if (dataAte !== "" && inicio > dataAte) return false;
          return true;
        },
        // Busca universal (src/lib/busca.ts): tudo o que a linha carrega.
        (item) =>
          casaBusca(
            textoPesquisavel(
              item.colaboradorNome,
              ROTULO_TIPO_OCORRENCIA[item.tipo],
              item.descricao,
              item.observacao,
              { data: item.data },
              { data: item.dataFim },
            ),
            busca,
          ),
      ],
    );
  }, [ocorrencias, busca, tipo, colaboradorId, dataDe, dataAte]);

  const podeAgir = podeEditar || podeExcluir;

  const colunas = React.useMemo<ColumnDef<OcorrenciaLista, unknown>[]>(() => {
    const base: ColumnDef<OcorrenciaLista, unknown>[] = [
      {
        accessorKey: "colaboradorNome",
        header: "Colaborador",
        cell: ({ row }) => (
          <span className="font-medium">{row.original.colaboradorNome}</span>
        ),
      },
      {
        accessorKey: "data",
        header: "Data",
        cell: ({ row }) => {
          const { data, dataFim, tipo } = row.original;
          const temPeriodo = tipo === "atestado" && dataFim && dataFim !== data;
          return (
            <span className="tabular-nums">
              {temPeriodo
                ? `${formatarData(data)} a ${formatarData(dataFim)}`
                : formatarData(data)}
            </span>
          );
        },
      },
      {
        accessorKey: "tipo",
        header: "Tipo",
        cell: ({ row }) => (
          <StatusBadge
            status={TIPO_STATUS[row.original.tipo]}
            rotulo={ROTULO_TIPO_OCORRENCIA[row.original.tipo]}
          />
        ),
      },
      {
        accessorKey: "descricao",
        header: "Descrição",
        cell: ({ row }) => (
          <span className="line-clamp-2 max-w-md">
            {row.original.descricao}
          </span>
        ),
      },
    ];

    if (!podeAgir) return base;

    base.push({
      id: "acoes",
      header: "",
      meta: { alinharDireita: true, fixa: true, rotulo: "Ações" },
      cell: ({ row }) => {
        const registro = row.original;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Ações de ${registro.colaboradorNome}`}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {podeEditar ? (
                <DropdownMenuItem onSelect={() => abrirEdicao(registro)}>
                  Editar
                </DropdownMenuItem>
              ) : null}
              {podeExcluir ? (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => pedirExclusao(registro)}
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
  }, [podeAgir, podeEditar, podeExcluir]);

  return (
    <>
      <DataTable
        idTabela="rh.ocorrencias"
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
                placeholder="Colaborador, tipo, descrição ou data"
              />
            ),
          },
          {
            id: "tipo",
            rotulo: "Tipo",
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
            id: "periodo",
            rotulo: "Período da ocorrência",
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
        ]}
        emptyState={
          <EmptyState
            className="border-none bg-transparent"
            icone={ClipboardList}
            titulo="Nenhuma ocorrência encontrada"
            descricao="Registre ausências e ocorrências por colaborador: advertências, suspensões, atestados, acidentes, elogios e outros."
            acao={
              podeCriar ? (
                <Button type="button" size="sm" onClick={abrirNovo}>
                  <Plus />
                  Nova ocorrência
                </Button>
              ) : undefined
            }
          />
        }
      />

      {podeEditar || podeCriar ? (
        <OcorrenciaFormDrawer
          aberto={drawerAberto}
          onAbertoChange={setDrawerAberto}
          colaboradores={colaboradores}
          ocorrencia={emEdicao}
          podeEditar={podeEditar}
          anexosIniciais={
            emEdicao ? (anexosPorRegistro[emEdicao.id] ?? []) : undefined
          }
        />
      ) : null}

      {podeExcluir ? (
        <ConfirmDialog
          aberto={confirmarAberto}
          onAbertoChange={setConfirmarAberto}
          titulo="Excluir ocorrência"
          descricao={
            aExcluir
              ? `Excluir a ocorrência de ${aExcluir.colaboradorNome}? Essa ação não pode ser desfeita.`
              : ""
          }
          textoConfirmar="Excluir"
          variante="destrutivo"
          onConfirmar={confirmarExclusao}
        />
      ) : null}
    </>
  );
}
