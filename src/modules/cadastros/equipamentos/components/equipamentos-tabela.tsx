"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Truck } from "lucide-react";

import {
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroSelect,
  FiltroSelectMulti,
  StatusBadge,
} from "@/components/canonicos";
import {
  opcoesDistintas,
  opcoesNumericasDistintas,
} from "@/modules/cadastros/_shared/opcoes-filtro";
import type {
  EquipamentoDocumento,
  EquipamentoLista,
} from "@/modules/cadastros/equipamentos/queries";
import {
  CONTROLE_POR,
  CONTROLE_POR_CONFIG,
  ROTULO_CLASSE_CONSUMO,
  PROPRIEDADES,
  ROTULO_PROPRIEDADE,
} from "@/modules/cadastros/equipamentos/schemas";
import { EquipamentosFormDrawer } from "./equipamentos-form-drawer";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { filtrarFacetado, juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { facetaAtivo } from "@/modules/cadastros/_shared/faceta-ativo";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";

type FiltroStatus = "ativos" | "inativos" | "todos";

const OPCOES_STATUS = [
  { valor: "ativos", rotulo: "Ativos" },
  { valor: "inativos", rotulo: "Inativos" },
];

const OPCOES_CONTROLE = CONTROLE_POR.map((controle) => ({
  valor: controle,
  rotulo: CONTROLE_POR_CONFIG[controle],
}));

const OPCOES_PROPRIEDADE = PROPRIEDADES.map((propriedade) => ({
  valor: propriedade,
  rotulo: ROTULO_PROPRIEDADE[propriedade],
}));

const colunas: ColumnDef<EquipamentoLista, unknown>[] = [
  {
    accessorKey: "codigo",
    header: "Código",
    size: 130,
    cell: ({ row }) =>
      row.original.codigo ? (
        <span className="codigo-doc">{row.original.codigo}</span>
      ) : (
        <span className="text-muted-foreground">-</span>
      ),
  },
  {
    accessorKey: "descricao",
    header: "Descrição",
    size: 340,
    cell: ({ row }) => (
      <span className="font-medium">{row.original.descricao}</span>
    ),
  },
  {
    accessorKey: "tipo",
    header: "Tipo",
    size: 170,
    // Secundária: código, descrição e placa já identificam o equipamento.
    meta: { ocultaPorPadrao: true },
    cell: ({ row }) =>
      row.original.tipo ? (
        <span>{row.original.tipo}</span>
      ) : (
        <span className="text-muted-foreground">-</span>
      ),
  },
  {
    accessorKey: "placa",
    header: "Placa",
    size: 130,
    cell: ({ row }) =>
      row.original.placa ? (
        <span className="codigo-doc">{row.original.placa}</span>
      ) : (
        <span className="text-muted-foreground">-</span>
      ),
  },
  {
    accessorKey: "propriedade",
    header: "De quem é",
    size: 170,
    cell: ({ row }) => ROTULO_PROPRIEDADE[row.original.propriedade],
  },
  {
    accessorKey: "classeConsumo",
    header: "Classe no combustível",
    size: 150,
    cell: ({ row }) => ROTULO_CLASSE_CONSUMO[row.original.classeConsumo],
  },
  {
    accessorKey: "ativo",
    header: "Ativo",
    size: 110,
    cell: ({ row }) =>
      row.original.ativo ? (
        <StatusBadge status="aprovado" rotulo="Ativo" />
      ) : (
        <StatusBadge status="rascunho" rotulo="Inativo" />
      ),
  },
];

export interface EquipamentosTabelaProps {
  equipamentos: EquipamentoLista[];
  documentosPorEquipamento: Record<string, EquipamentoDocumento[]>;
  podeEditar: boolean;
}

/**
 * Listagem de equipamentos: busca por código, descrição ou placa, e filtros de
 * status, tipo, marca, forma de controle e ano. Clicar numa linha abre o drawer
 * de edição (com a seção de documentos) quando o usuário tem permissão de
 * editar.
 *
 * A página carrega a frota inteira, então filtrar em memória está correto.
 */
export function EquipamentosTabela({
  equipamentos,
  documentosPorEquipamento,
  podeEditar,
}: EquipamentosTabelaProps) {
  const [selecionadoId, setSelecionadoId] = React.useState<string | null>(null);
  const [aberto, setAberto] = React.useState(false);
  const [busca, setBusca] = useFiltroSessao("busca", "");
  // "todos" para não mudar o que a tela mostra hoje: a listagem nunca escondeu
  // equipamento inativo, e ganhar um filtro não pode sumir com linha nenhuma.
  const [status, setStatus] = useFiltroSessao<FiltroStatus>("status", "todos", ["ativos", "inativos", "todos"]);
  const [tipo, setTipo] = useFiltroSessao("tipo", "");
  const [marca, setMarca] = useFiltroSessao("marca", "");
  const [controle, setControle] = useFiltroSessao("controle", "");
  const [propriedade, setPropriedade] = useFiltroSessao("propriedade", "");
  const [ano, setAno] = useFiltroSessao("ano", "");

  // Deriva da prop pra refletir edições depois do revalidatePath.
  const equipamentoSelecionado =
    equipamentos.find((equipamento) => equipamento.id === selecionadoId) ?? null;
  const documentos = selecionadoId
    ? (documentosPorEquipamento[selecionadoId] ?? [])
    : [];

  // Tipo e marca são texto livre no cadastro: as opções são o que já existe.
  const opcoesTipo = React.useMemo(
    () => opcoesDistintas(equipamentos.map((e) => e.tipo)),
    [equipamentos],
  );
  const opcoesMarca = React.useMemo(
    () => opcoesDistintas(equipamentos.map((e) => e.marca)),
    [equipamentos],
  );
  const opcoesAno = React.useMemo(
    () => opcoesNumericasDistintas(equipamentos.map((e) => e.ano)),
    [equipamentos],
  );

  // Facetado: cada filtro só oferece o que existe na lista filtrada pelos
  // outros (ver `_shared/filtros-facetados`).
  const { linhas: dados, opcoes } = React.useMemo(() => {
    return filtrarFacetado(
      equipamentos,
      {
        status: facetaAtivo<EquipamentoLista>(status),
        tipo: { selecionados: selecaoMulti(tipo), chave: (e) => e.tipo },
        marca: { selecionados: selecaoMulti(marca), chave: (e) => e.marca },
        controle: { selecionados: selecaoMulti(controle), chave: (e) => e.controlePor },
        propriedade: {
          selecionados: selecaoMulti(propriedade),
          chave: (e) => e.propriedade,
        },
        ano: { selecionados: selecaoMulti(ano), chave: (e) => String(e.ano ?? "") },
      },
      [
        // Busca universal (src/lib/busca.ts): código, descrição e placa (os três
        // jeitos de alguém apontar uma máquina no pátio) e o resto do cadastro.
        (equipamento) =>
          casaBusca(
            textoPesquisavel(
              equipamento.codigo,
              equipamento.descricao,
              equipamento.placa,
              equipamento.tipo,
              equipamento.marca,
              equipamento.modelo,
              equipamento.ano,
              equipamento.numeroSerie,
              equipamento.status,
              equipamento.propriedade,
              { data: equipamento.dataAquisicao },
            ),
            busca,
          ),
      ],
    );
  }, [equipamentos, busca, status, tipo, marca, controle, propriedade, ano]);

  function abrirEdicao(equipamento: EquipamentoLista) {
    if (!podeEditar) return;
    setSelecionadoId(equipamento.id);
    setAberto(true);
  }

  return (
    <>
      <DataTable
        idTabela="cadastros.equipamentos"
        columns={colunas}
        data={dados}
        filtros={[
          {
            id: "busca",
            rotulo: "Busca por código, descrição ou placa",
            fixo: true,
            // Entra no "Limpar filtros": sem isto o botão limpa os seletores e
            // deixa o texto da busca filtrando a lista.
            temValor: busca !== "",
            onLimpar: () => setBusca(""),
            elemento: (
              <FiltroBusca
                valor={busca}
                onValorChange={setBusca}
                placeholder="Código, placa, marca, modelo ou ano"
              />
            ),
          },
          {
            id: "status",
            rotulo: "Status",
            ocultoPorPadrao: true,
            temValor: status !== "todos",
            onLimpar: () => setStatus("todos"),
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
                opcoes={opcoes("tipo", opcoesTipo)}
                placeholder="Tipo"
                todosRotulo="Todos os tipos"
                className="max-w-56"
              />
            ),
          },
          {
            id: "marca",
            rotulo: "Marca",
            ocultoPorPadrao: true,
            temValor: marca !== "",
            onLimpar: () => setMarca(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(marca)}
                onValoresChange={(valores) => setMarca(juntarSelecao(valores))}
                opcoes={opcoes("marca", opcoesMarca)}
                placeholder="Marca"
                todosRotulo="Todas as marcas"
                className="max-w-56"
              />
            ),
          },
          {
            id: "propriedade",
            rotulo: "De quem é",
            temValor: propriedade !== "",
            onLimpar: () => setPropriedade(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(propriedade)}
                onValoresChange={(valores) => setPropriedade(juntarSelecao(valores))}
                opcoes={opcoes("propriedade", OPCOES_PROPRIEDADE)}
                placeholder="De quem é"
                todosRotulo="Todas"
              />
            ),
          },
          {
            id: "controle",
            rotulo: "Forma de controle",
            ocultoPorPadrao: true,
            temValor: controle !== "",
            onLimpar: () => setControle(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(controle)}
                onValoresChange={(valores) => setControle(juntarSelecao(valores))}
                opcoes={opcoes("controle", OPCOES_CONTROLE)}
                placeholder="Controle"
                todosRotulo="Todas as formas"
              />
            ),
          },
          {
            id: "ano",
            rotulo: "Ano",
            ocultoPorPadrao: true,
            temValor: ano !== "",
            onLimpar: () => setAno(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(ano)}
                onValoresChange={(valores) => setAno(juntarSelecao(valores))}
                opcoes={opcoes("ano", opcoesAno)}
                placeholder="Ano"
                todosRotulo="Todos os anos"
              />
            ),
          },
        ]}
        onRowClick={podeEditar ? abrirEdicao : undefined}
        emptyState={
          <EmptyState
            icone={Truck}
            titulo="Nenhum equipamento encontrado"
            descricao="Ajuste os filtros ou cadastre o primeiro equipamento"
            className="border-none bg-transparent"
          />
        }
      />

      <EquipamentosFormDrawer
        key={equipamentoSelecionado?.id ?? "nenhum"}
        aberto={aberto}
        onAbertoChange={setAberto}
        equipamento={equipamentoSelecionado}
        documentos={documentos}
        podeEditar={podeEditar}
      />
    </>
  );
}
