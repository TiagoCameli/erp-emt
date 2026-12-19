"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal, Plus, Tags } from "lucide-react";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { toast } from "@/components/canonicos/toast";

import {
  BarraFiltrosConfiguravel,
  colunaNumero,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroSelect,
  FiltroSelectMulti,
  StatusBadge,
} from "@/components/canonicos";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { CLASSE_COR_GRUPO } from "@/modules/cadastros/_shared/insumo-grupos";
import { alternarAtivo, excluir } from "@/modules/cadastros/categorias/actions";
import type {
  CategoriaCustoOpcao,
  CategoriaLista,
  GrupoComCategorias,
  GrupoOpcao,
} from "@/modules/cadastros/categorias/queries";
import { filtrarFacetado, juntarSelecao, selecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { facetaAtivo } from "@/modules/cadastros/_shared/faceta-ativo";
import { CategoriasFormDrawer } from "./categorias-form-drawer";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";

export interface CategoriasTabelaProps {
  grupos: GrupoComCategorias[];
  opcoesGrupo: GrupoOpcao[];
  /** Categorias de custo (DRE) para o seletor da subcategoria. */
  categoriasCusto: CategoriaCustoOpcao[];
  podeCriar: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
}

const OPCOES_STATUS = [
  { valor: "ativos", rotulo: "Ativas" },
  { valor: "inativos", rotulo: "Inativas" },
];

/**
 * Subcategoria vazia é a que se pode apagar; subcategoria com insumo é a que o
 * banco recusa apagar. Separar as duas é o filtro que a faxina do cadastro pede.
 */
const OPCOES_INSUMOS = [
  { valor: "com", rotulo: "Com insumos" },
  { valor: "sem", rotulo: "Sem insumos" },
];

/**
 * Categorias de insumo em 2 níveis: uma seção por grupo fixo, com as
 * subcategorias dentro. Grupo não tem CRUD (é semeado no banco); o que se cria,
 * edita e desativa é a subcategoria, sempre dentro de um grupo.
 *
 * A contagem de insumos por subcategoria fica visível porque é ela que diz se a
 * exclusão vai passar: subcategoria com insumo vinculado é recusada pelo banco.
 */
export function CategoriasTabela({
  grupos,
  opcoesGrupo,
  categoriasCusto,
  podeCriar,
  podeEditar,
  podeExcluir,
}: CategoriasTabelaProps) {
  const [busca, setBusca] = useFiltroSessao("busca", "");
  const [status, setStatus] = useFiltroSessao("status", "ativos");
  const [grupoId, setGrupoId] = useFiltroSessao("grupoId", "");
  const [comInsumos, setComInsumos] = useFiltroSessao("comInsumos", "");

  const [drawerAberto, setDrawerAberto] = React.useState(false);
  const [emEdicao, setEmEdicao] = React.useState<CategoriaLista | null>(null);
  const [grupoNovo, setGrupoNovo] = React.useState<string | null>(null);
  const [aExcluir, setAExcluir] = React.useState<CategoriaLista | null>(null);

  function abrirNova(grupoId: string) {
    setEmEdicao(null);
    setGrupoNovo(grupoId);
    setDrawerAberto(true);
  }

  function abrirEdicao(categoria: CategoriaLista) {
    setEmEdicao(categoria);
    setGrupoNovo(null);
    setDrawerAberto(true);
  }

  async function aoAlternarAtivo(categoria: CategoriaLista) {
    const resultado = await alternarAtivo(categoria.id, !categoria.ativo);
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success(
      categoria.ativo ? "Subcategoria desativada" : "Subcategoria ativada",
    );
  }

  async function aoExcluir(categoria: CategoriaLista, motivo: string) {
    const resultado = await excluir(categoria.id, motivo);
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success("Subcategoria movida para a lixeira");
  }

  // Facetado: cada filtro só oferece o que existe na lista filtrada pelos
  // outros (ver `_shared/filtros-facetados`). A faceta roda sobre as
  // subcategorias achatadas, cada uma com o grupo dela.
  const { filtrados, opcoes } = React.useMemo(() => {
    const achatadas = grupos.flatMap((grupo) =>
      grupo.categorias.map((categoria) => ({ grupoId: grupo.id, categoria })),
    );
    const resultado = filtrarFacetado(
      achatadas,
      {
        status: facetaAtivo(status, (linha: { categoria: { ativo: boolean } }) =>
          linha.categoria.ativo,
        ),
        grupo: { selecionados: selecaoMulti(grupoId), chave: (linha) => linha.grupoId },
        insumos: {
          selecionados: selecao(comInsumos),
          casa: ({ categoria }, valor) =>
            valor === "com"
              ? categoria.insumos > 0
              : valor === "sem"
                ? categoria.insumos === 0
                : true,
        },
      },
      [({ categoria }) => casaBusca(textoPesquisavel(categoria.nome), busca)],
    );
    const visiveis = new Set(resultado.linhas.map((linha) => linha.categoria.id));
    return {
      opcoes: resultado.opcoes,
      filtrados: grupos
        // Filtrar por grupo esconde a seção inteira: é o jeito de olhar um grupo
        // sem as outras três seções no caminho.
        .filter((grupo) => grupoId === "" || selecaoMulti(grupoId).includes(grupo.id))
        .map((grupo) => ({
          ...grupo,
          categorias: grupo.categorias.filter((categoria) =>
            visiveis.has(categoria.id),
          ),
        })),
    };
  }, [grupos, status, busca, grupoId, comInsumos]);

  const colunas = React.useMemo<ColumnDef<CategoriaLista, unknown>[]>(() => {
    const base: ColumnDef<CategoriaLista, unknown>[] = [
      {
        accessorKey: "nome",
        header: "Subcategoria",
        size: 340,
        cell: ({ row }) => (
          <span className="font-medium">{row.original.nome}</span>
        ),
      },
      {
        // A categoria de custo desta subcategoria: é ela que classifica no DRE
        // toda compra dos insumos dela. Vazia trava a aprovação de qualquer OC
        // que use um insumo desta subcategoria, então destaca em vez de mostrar
        // um traço discreto igual ao das colunas opcionais.
        accessorKey: "categoriaCustoNome",
        header: "Categoria de custo",
        size: 220,
        cell: ({ row }) =>
          row.original.categoriaCustoNome ? (
            <span>{row.original.categoriaCustoNome}</span>
          ) : (
            <span className="text-status-pendente">Sem categoria</span>
          ),
      },
      // Contagem: o helper canônico é quem declara direita + tabular-nums.
      colunaNumero<CategoriaLista>("insumos", "Insumos"),
      {
        accessorKey: "ativo",
        header: "Status",
        size: 110,
        cell: ({ row }) =>
          row.original.ativo ? (
            <StatusBadge status="aprovado" rotulo="Ativa" />
          ) : (
            <StatusBadge status="rascunho" rotulo="Inativa" />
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
        const categoria = row.original;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Ações de ${categoria.nome}`}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {podeEditar ? (
                <>
                  <DropdownMenuItem onSelect={() => abrirEdicao(categoria)}>
                    Editar
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => void aoAlternarAtivo(categoria)}
                  >
                    {categoria.ativo ? "Desativar" : "Ativar"}
                  </DropdownMenuItem>
                </>
              ) : null}
              {podeEditar && podeExcluir ? <DropdownMenuSeparator /> : null}
              {podeExcluir ? (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setAExcluir(categoria)}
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
  }, [podeEditar, podeExcluir]);

  return (
    <>
      {/* A tela tem uma tabela por grupo, então os filtros não cabem no
          `filtros` de nenhum DataTable: ficam nesta barra, com o mesmo menu
          "Filtros" e a mesma memória por usuário. */}
      <BarraFiltrosConfiguravel
        idTabela="cadastros.categorias.filtros"
        filtros={[
          {
            id: "busca",
            rotulo: "Busca por subcategoria",
            fixo: true,
            // Entra no "Limpar filtros": sem isto o botão limpa os seletores e
            // deixa o texto da busca filtrando a lista.
            temValor: busca !== "",
            onLimpar: () => setBusca(""),
            elemento: (
              <FiltroBusca
                valor={busca}
                onValorChange={setBusca}
                placeholder="Buscar subcategoria"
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
                  setStatus(valor === "" ? "todos" : valor)
                }
                opcoes={opcoes("status", OPCOES_STATUS)}
                placeholder="Status"
                todosRotulo="Todas"
              />
            ),
          },
          {
            id: "grupo",
            rotulo: "Grupo",
            ocultoPorPadrao: true,
            temValor: grupoId !== "",
            onLimpar: () => setGrupoId(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(grupoId)}
                onValoresChange={(valores) => setGrupoId(juntarSelecao(valores))}
                opcoes={opcoes(
                  "grupo",
                  opcoesGrupo.map((grupo) => ({
                    valor: grupo.id,
                    rotulo: grupo.nome,
                  })),
                )}
                placeholder="Grupo"
                todosRotulo="Todos os grupos"
              />
            ),
          },
          {
            id: "insumos",
            rotulo: "Uso em insumos",
            ocultoPorPadrao: true,
            temValor: comInsumos !== "",
            onLimpar: () => setComInsumos(""),
            elemento: (
              <FiltroSelect
                valor={comInsumos}
                onValorChange={setComInsumos}
                opcoes={opcoes("insumos", OPCOES_INSUMOS)}
                placeholder="Insumos"
                todosRotulo="Com e sem insumos"
              />
            ),
          },
        ]}
      />

      <div className="flex flex-col gap-6">
        {filtrados.map((grupo) => (
          <section key={grupo.id} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "rounded-md px-2 py-0.5 text-legenda font-medium",
                    CLASSE_COR_GRUPO[grupo.cor],
                  )}
                >
                  {grupo.nome}
                </span>
                <span className="text-legenda text-muted-foreground">
                  {grupo.categorias.length} subcategoria
                  {grupo.categorias.length === 1 ? "" : "s"} · {grupo.insumos}{" "}
                  insumo{grupo.insumos === 1 ? "" : "s"}
                </span>
              </div>
              {podeCriar ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => abrirNova(grupo.id)}
                >
                  <Plus />
                  Nova subcategoria
                </Button>
              ) : null}
            </div>

            {/* Um idTabela só para as tabelas de todos os grupos: as colunas
                são as mesmas, e quem arruma a largura numa espera ver igual
                nas outras. */}
            <DataTable
              idTabela="cadastros.categorias"
              columns={colunas}
              data={grupo.categorias}
              emptyState={
                <EmptyState
                  icone={Tags}
                  titulo="Nenhuma subcategoria neste grupo"
                  descricao="Ajuste os filtros ou cadastre uma subcategoria."
                  className="border-none bg-transparent"
                />
              }
            />
          </section>
        ))}
      </div>

      {podeCriar || podeEditar ? (
        <CategoriasFormDrawer
          key={emEdicao?.id ?? grupoNovo ?? "nova"}
          aberto={drawerAberto}
          onAbertoChange={setDrawerAberto}
          categoria={emEdicao}
          grupoPadrao={grupoNovo}
          grupos={opcoesGrupo}
          categoriasCusto={categoriasCusto}
        />
      ) : null}

      <ConfirmDialog
        aberto={aExcluir !== null}
        onAbertoChange={(aberto) => {
          if (!aberto) setAExcluir(null);
        }}
        titulo="Excluir subcategoria"
        descricao={
          aExcluir && aExcluir.insumos > 0
            ? `Esta subcategoria tem ${aExcluir.insumos} insumo(s) vinculado(s) e o banco vai recusar a exclusão. Mova os insumos para outra subcategoria antes: lista de insumos, seleção múltipla, "Alterar categoria".`
            : "A subcategoria vai para a lixeira e pode ser restaurada. Informe o motivo."
        }
        textoConfirmar="Excluir"
        variante="destrutivo"
        exigeMotivo
        onConfirmar={async (motivo) => {
          if (aExcluir) await aoExcluir(aExcluir, motivo ?? "");
          setAExcluir(null);
        }}
      />
    </>
  );
}
