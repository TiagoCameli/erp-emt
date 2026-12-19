"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  FolderTree,
  ListTree,
  Lock,
  MoreHorizontal,
  Plus,
} from "lucide-react";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { toast } from "@/components/canonicos/toast";

import {
  BarraFiltrosConfiguravel,
  ConfirmDialog,
  EmptyState,
  FiltroBusca,
  FiltroSelect,
  FiltroSelectMulti,
  MoneyText,
  StatusBadge,
  type OpcaoFiltro,
} from "@/components/canonicos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { alternarAtivo, excluirNo } from "@/modules/cadastros/centros-custo/actions";
import type {
  AplicacaoDaEtapa,
  ContaParaAplicacao,
  NoCentroCusto,
} from "@/modules/cadastros/centros-custo/queries";
import {
  ROTULO_PRODUTO_APLICACAO,
  ROTULO_TIPO_CENTRO,
  TIPOS_CENTRO,
  type TipoCentro,
} from "@/modules/cadastros/centros-custo/schemas";
import { NoFormDrawer, type ModoNo } from "./no-form-drawer";
import { filtrarFacetado, juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { facetaAtivo } from "@/modules/cadastros/_shared/faceta-ativo";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";
import { motivoParaNaoDesativar } from "@/modules/cadastros/centros-custo/travas-de-status";

const OPCOES_STATUS = [
  { valor: "ativos", rotulo: "Ativos" },
  { valor: "inativos", rotulo: "Inativos" },
];

const OPCOES_TIPO = TIPOS_CENTRO.map((tipo) => ({
  valor: tipo,
  rotulo: ROTULO_TIPO_CENTRO[tipo],
}));

/** Os 3 níveis da árvore, nos nomes que a tela usa. */
const OPCOES_NIVEL = [
  { valor: "1", rotulo: "Centro" },
  { valor: "2", rotulo: "Etapa" },
  { valor: "3", rotulo: "Item" },
];

export interface ArvoreCentrosCustoProps {
  nos: NoCentroCusto[];
  podeCriar: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
  /**
   * Por nó, o código que impede excluí-lo (`em_uso`, `tem_filhos`...). Nó fora
   * do mapa pode ser excluído: etapa ou item manual sem custo nenhum.
   */
  bloqueiosExclusao: Record<string, string>;
  /** Conta e tipo de cada etapa de Investimentos, por id da etapa. */
  aplicacoes: Record<string, AplicacaoDaEtapa>;
  /** Contas que podem receber aplicação (correntes e poupanças ativas). */
  contas: ContaParaAplicacao[];
}

/** Nó já com a lista de filhos resolvida, para renderização recursiva. */
interface NoArvore extends NoCentroCusto {
  filhos: NoArvore[];
}

/**
 * True quando o nó é gerido pelo sistema: de sistema, gerado por equipamento,
 * raiz de obra (espelha o nome da obra) ou qualquer centro de nível 1.
 */
function ehGerido(no: NoCentroCusto): boolean {
  return (
    no.nivel === 1 || no.sistema || no.equipamento_id !== null || no.obra_id !== null
  );
}

/**
 * Monta a hierarquia a partir da lista plana, indexando por pai_id. A query
 * devolve plano (3 níveis, volume pequeno) e a árvore é montada aqui, dona do
 * estado de expansão.
 */
function montarArvore(nos: NoCentroCusto[]): NoArvore[] {
  const porId = new Map<string, NoArvore>();
  for (const no of nos) {
    porId.set(no.id, { ...no, filhos: [] });
  }

  const raizes: NoArvore[] = [];
  for (const no of porId.values()) {
    if (no.pai_id && porId.has(no.pai_id)) {
      porId.get(no.pai_id)!.filhos.push(no);
    } else {
      raizes.push(no);
    }
  }

  return raizes;
}

/** Filtros que valem nó a nó, em qualquer nível da árvore. */
interface FiltrosDeLinha {
  /** Busca digitada, sem espaço nas pontas (a busca universal normaliza o resto). */
  termo: string;
  /** "todos" | "ativos" | "inativos". */
  status: string;
  /** "" | "1" | "2" | "3". */
  nivel: string;
}

/** True quando nenhum filtro de linha está ativo: a árvore sai intocada. */
function semFiltroDeLinha(filtros: FiltrosDeLinha): boolean {
  return (
    filtros.termo === "" && filtros.status === "todos" && filtros.nivel === ""
  );
}

function noCasa(no: NoCentroCusto, filtros: FiltrosDeLinha): boolean {
  if (filtros.status === "ativos" && !no.ativo) return false;
  if (filtros.status === "inativos" && no.ativo) return false;
  if (filtros.nivel !== "" && !selecaoMulti(filtros.nivel).includes(String(no.nivel))) return false;
  // Busca universal (src/lib/busca.ts): nome e código, sem acento e por palavra.
  return casaBusca(textoPesquisavel(no.nome, no.codigo), filtros.termo);
}

/**
 * Filtra a árvore nó a nó, mantendo o ramo de quem casa: o nó fica quando ele
 * mesmo casa ou quando algum descendente dele casou, senão o resultado
 * apareceria solto, sem o centro e a etapa que dizem onde ele mora.
 */
function filtrarArvore(nos: NoArvore[], filtros: FiltrosDeLinha): NoArvore[] {
  if (semFiltroDeLinha(filtros)) return nos;
  const resultado: NoArvore[] = [];
  for (const no of nos) {
    const filhos = filtrarArvore(no.filhos, filtros);
    if (noCasa(no, filtros) || filhos.length > 0) {
      resultado.push({ ...no, filhos });
    }
  }
  return resultado;
}

/**
 * Tipo e obra são propriedade do nó de NÍVEL 1: o filtro derruba ou mantém o
 * centro inteiro, com etapas e itens. Filtrar nó a nó daria resultado errado,
 * porque etapa e item têm tipo e obra nulos e nunca casariam.
 */
function filtrarRaizes(
  raizes: NoArvore[],
  tipo: string,
  obraId: string,
): NoArvore[] {
  if (tipo === "" && obraId === "") return raizes;
  return raizes.filter((raiz) => {
    if (tipo !== "" && !selecaoMulti(tipo).includes(raiz.tipo ?? "")) return false;
    if (obraId !== "" && !selecaoMulti(obraId).includes(raiz.obra_id ?? "")) return false;
    return true;
  });
}

const INDENTACAO_PX = 24;

/** Centro raiz de sócio ou empresa ligada também sai pela árvore, quando vazio. */
const TITULO_EXCLUIR_DO_NIVEL: Record<1 | 2 | 3, string> = {
  1: "Excluir centro",
  2: "Excluir etapa",
  3: "Excluir item",
};
const EXCLUIDO_DO_NIVEL: Record<1 | 2 | 3, string> = {
  1: "Centro excluído",
  2: "Etapa excluída",
  3: "Item excluído",
};

export function ArvoreCentrosCusto({
  nos,
  podeCriar,
  podeEditar,
  podeExcluir,
  bloqueiosExclusao,
  aplicacoes,
  contas,
}: ArvoreCentrosCustoProps) {
  const [busca, setBusca] = useFiltroSessao("busca", "");
  // "todos" para não mudar o que a tela mostra hoje: a árvore sempre exibiu nó
  // inativo (esmaecido), e ganhar um filtro não pode sumir com galho nenhum.
  const [status, setStatus] = useFiltroSessao("status", "todos");
  const [tipo, setTipo] = useFiltroSessao("tipo", "");
  const [obraId, setObraId] = useFiltroSessao("obraId", "");
  const [nivel, setNivel] = useFiltroSessao("nivel", "");
  const [expandidos, setExpandidos] = React.useState<Set<string>>(() => {
    // Centros (nível 1) começam expandidos para mostrar a estrutura.
    return new Set(nos.filter((no) => no.nivel === 1).map((no) => no.id));
  });

  const [drawerAberto, setDrawerAberto] = React.useState(false);
  const [modo, setModo] = React.useState<ModoNo | null>(null);
  const [aDesativar, setADesativar] = React.useState<NoCentroCusto | null>(null);
  const [aExcluir, setAExcluir] = React.useState<NoCentroCusto | null>(null);

  const termo = busca.trim();

  // Obras vindas dos próprios centros: a raiz de obra espelha o nome da obra, e
  // é ela que carrega o obra_id.
  const opcoesObra = React.useMemo<OpcaoFiltro[]>(() => {
    const porId = new Map<string, string>();
    for (const no of nos) {
      if (no.nivel === 1 && no.obra_id) porId.set(no.obra_id, no.nome);
    }
    return [...porId.entries()]
      .map(([valor, rotulo]) => ({ valor, rotulo }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  }, [nos]);

  const filtrosDeLinha = React.useMemo<FiltrosDeLinha>(
    () => ({ termo, status, nivel }),
    [termo, status, nivel],
  );

  const arvore = React.useMemo(() => {
    const completa = filtrarRaizes(montarArvore(nos), tipo, obraId);
    return filtrarArvore(completa, filtrosDeLinha);
  }, [nos, tipo, obraId, filtrosDeLinha]);

  // Facetado: cada filtro só oferece o que existe nos nós que passam nos
  // outros (ver `_shared/filtros-facetados`). Vale a regra da árvore: tipo e
  // obra são do centro raiz, status, nível e busca são do próprio nó. A árvore
  // exibida continua saindo de `filtrarArvore`; daqui saem só as opções.
  const { opcoes } = React.useMemo(() => {
    const porId = new Map(nos.map((no) => [no.id, no]));
    function raizDe(no: NoCentroCusto): NoCentroCusto {
      let atual = no;
      const vistos = new Set<string>();
      while (atual.pai_id && porId.has(atual.pai_id) && !vistos.has(atual.id)) {
        vistos.add(atual.id);
        atual = porId.get(atual.pai_id)!;
      }
      return atual;
    }
    const linhas = nos.map((no) => ({ no, raiz: raizDe(no) }));
    return filtrarFacetado(
      linhas,
      {
        status: facetaAtivo(status, (linha: { no: NoCentroCusto }) => linha.no.ativo),
        tipo: { selecionados: selecaoMulti(tipo), chave: (linha) => linha.raiz.tipo },
        obra: { selecionados: selecaoMulti(obraId), chave: (linha) => linha.raiz.obra_id },
        nivel: {
          selecionados: selecaoMulti(nivel),
          chave: (linha) => String(linha.no.nivel),
        },
      },
      [
        ({ no }) => casaBusca(textoPesquisavel(no.nome, no.codigo), termo),
      ],
    );
  }, [nos, status, tipo, obraId, nivel, termo]);

  // Com filtro de linha ativo, expande tudo para revelar os resultados.
  const filtrando = !semFiltroDeLinha(filtrosDeLinha);
  // Inclui tipo e obra: é o que decide se a árvore vazia é "não achou" ou
  // "ainda não tem", e mandar "cadastre uma obra" para quem só filtrou errado
  // seria mentira.
  const algumFiltroAtivo = filtrando || tipo !== "" || obraId !== "";

  function alternarExpandido(id: string) {
    setExpandidos((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(id)) proximo.delete(id);
      else proximo.add(id);
      return proximo;
    });
  }

  function abrirCriarEtapa(pai: NoCentroCusto) {
    setModo({ tipo: "criar-etapa", pai });
    setDrawerAberto(true);
  }

  function abrirCriarItem(pai: NoCentroCusto) {
    setModo({ tipo: "criar-item", pai });
    setDrawerAberto(true);
  }

  function abrirEditar(no: NoCentroCusto) {
    setModo({ tipo: "editar", no, investimento: ehEtapaDeInvestimento(no) });
    setDrawerAberto(true);
  }

  async function aoDesativar() {
    if (!aDesativar) return;
    const resultado = await alternarAtivo(aDesativar.id, !aDesativar.ativo);
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success(aDesativar.ativo ? "Nó desativado" : "Nó ativado");
    setADesativar(null);
  }

  async function aoExcluir(motivo?: string) {
    if (!aExcluir) return false;
    const resultado = await excluirNo(aExcluir.id, motivo ?? "");
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return false;
    }
    toast.success(EXCLUIDO_DO_NIVEL[aExcluir.nivel]);
    setAExcluir(null);
  }

  async function aoReativar(no: NoCentroCusto) {
    const resultado = await alternarAtivo(no.id, true);
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success("Nó ativado");
  }

  // Etapa sob o centro Investimentos: é uma aplicação, tem conta e tipo.
  const tipoPorId = React.useMemo(
    () => new Map(nos.map((no) => [no.id, no.tipo])),
    [nos],
  );
  function ehEtapaDeInvestimento(no: NoCentroCusto): boolean {
    return no.nivel === 2 && !!no.pai_id && tipoPorId.get(no.pai_id) === "investimento";
  }

  function renderNo(no: NoArvore, profundidade: number): React.ReactNode {
    const temFilhos = no.filhos.length > 0;
    const aberto = filtrando || expandidos.has(no.id);
    const gerido = ehGerido(no);
    const tipoCentro = no.nivel === 1 ? (no.tipo as TipoCentro | null) : null;

    // Quem pode receber filho: centro recebe etapa, etapa recebe item.
    const podeAdicionarEtapa = podeCriar && no.nivel === 1;
    const podeAdicionarItem = podeCriar && no.nivel === 2;
    // Editar: nó manual edita tudo; nó gerido só orçamento (ainda abre o drawer).
    const podeAbrirEditar = podeEditar;
    // As duas metades vêm da MESMA regra que a action aplica: menu que oferece
    // o que o servidor recusa é promessa quebrada, e trava de servidor sem item
    // de menu é beco sem saída. Ver `travas-de-status.ts`.
    const mostrarDesativar =
      no.ativo &&
      podeEditar &&
      motivoParaNaoDesativar({ nivel: no.nivel, gerido }) === null;
    // Ativar: qualquer nó inativo, CENTRO INCLUSIVE.
    const mostrarAtivar = !no.ativo && podeEditar;
    // Excluir: o banco diz quem pode (etapa ou item manual, sem filhos e sem
    // custo nenhum ligado); fora do mapa de bloqueios é exclusão liberada.
    const mostrarExcluir = podeExcluir && !(no.id in bloqueiosExclusao);
    const temAcoes =
      podeAdicionarEtapa ||
      podeAdicionarItem ||
      podeAbrirEditar ||
      mostrarDesativar ||
      mostrarAtivar ||
      mostrarExcluir;

    return (
      <React.Fragment key={no.id}>
        <div
          className={cn(
            "group flex items-center gap-2 rounded-md py-1.5 pr-2 transition-colors hover:bg-surface",
          )}
          style={{ paddingLeft: profundidade * INDENTACAO_PX + 4 }}
        >
          {temFilhos ? (
            <button
              type="button"
              onClick={() => alternarExpandido(no.id)}
              className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
              aria-label={aberto ? `Recolher ${no.nome}` : `Expandir ${no.nome}`}
              aria-expanded={aberto}
            >
              {aberto ? (
                <ChevronDown className="size-4" />
              ) : (
                <ChevronRight className="size-4" />
              )}
            </button>
          ) : (
            <span className="size-5 shrink-0" aria-hidden />
          )}

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={cn(
                "truncate",
                no.nivel === 1 ? "font-semibold" : "font-medium",
                // Inativo se diz no selo "Inativo" e no tom do nome, não em
                // opacidade: a linha a 50% deixava o código abaixo de 2:1.
                !no.ativo && "text-muted-foreground",
              )}
            >
              {no.nome}
            </span>

            {no.codigo ? (
              <span className="shrink-0 font-mono text-legenda text-muted-foreground">
                {no.codigo}
              </span>
            ) : null}

            {ehEtapaDeInvestimento(no) ? (
              aplicacoes[no.id] ? (
                <span className="truncate text-legenda text-muted-foreground">
                  {ROTULO_PRODUTO_APLICACAO[aplicacoes[no.id]!.produto]} ·{" "}
                  {aplicacoes[no.id]!.contaNome}
                </span>
              ) : (
                <StatusBadge
                  status="pendente"
                  rotulo="Sem conta"
                  className="shrink-0"
                />
              )
            ) : null}

            {tipoCentro ? (
              <Badge
                variant="secondary"
                className="shrink-0 border-transparent bg-accent/15 text-accent-foreground"
              >
                {ROTULO_TIPO_CENTRO[tipoCentro]}
              </Badge>
            ) : null}

            {gerido ? (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      className="flex size-5 shrink-0 items-center justify-center text-muted-foreground"
                      aria-label="Gerido pelo sistema"
                    >
                      <Lock className="size-3.5" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    Gerido pelo sistema, só o orçamento pode mudar
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : null}

            {!no.ativo ? (
              <StatusBadge
                status="rascunho"
                rotulo="Inativo"
                className="shrink-0"
              />
            ) : null}
          </div>

          {no.orcamento !== null ? (
            <MoneyText valor={no.orcamento} className="shrink-0" />
          ) : null}

          {temAcoes ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100"
                  aria-label={`Ações de ${no.nome}`}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {podeAdicionarEtapa ? (
                  <DropdownMenuItem onSelect={() => abrirCriarEtapa(no)}>
                    <Plus />
                    Adicionar etapa
                  </DropdownMenuItem>
                ) : null}
                {podeAdicionarItem ? (
                  <DropdownMenuItem onSelect={() => abrirCriarItem(no)}>
                    <Plus />
                    Adicionar item
                  </DropdownMenuItem>
                ) : null}
                {podeAbrirEditar ? (
                  <DropdownMenuItem onSelect={() => abrirEditar(no)}>
                    {gerido ? "Editar orçamento" : "Editar"}
                  </DropdownMenuItem>
                ) : null}
                {mostrarDesativar || mostrarAtivar || mostrarExcluir ? (
                  <>
                    <DropdownMenuSeparator />
                    {mostrarDesativar ? (
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setADesativar(no)}
                      >
                        Desativar
                      </DropdownMenuItem>
                    ) : null}
                    {mostrarAtivar ? (
                      <DropdownMenuItem onSelect={() => aoReativar(no)}>
                        Ativar
                      </DropdownMenuItem>
                    ) : null}
                    {mostrarExcluir ? (
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setAExcluir(no)}
                      >
                        Excluir
                      </DropdownMenuItem>
                    ) : null}
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <span className="size-8 shrink-0" aria-hidden />
          )}
        </div>

        {aberto && temFilhos
          ? no.filhos.map((filho) => renderNo(filho, profundidade + 1))
          : null}
      </React.Fragment>
    );
  }

  return (
    <>
      {/* A tela é uma árvore, não um DataTable, então os filtros não têm o
          `filtros` da tabela onde morar: ficam nesta barra, com o mesmo menu
          "Filtros" e a mesma memória por usuário. */}
      <BarraFiltrosConfiguravel
        idTabela="cadastros.centros-custo.filtros"
        filtros={[
          {
            id: "busca",
            rotulo: "Busca por nome ou código",
            fixo: true,
            // Entra no "Limpar filtros": sem isto o botão limpa os seletores e
            // deixa o texto da busca filtrando a lista.
            temValor: busca !== "",
            onLimpar: () => setBusca(""),
            elemento: (
              <FiltroBusca
                valor={busca}
                onValorChange={setBusca}
                placeholder="Buscar por nome ou código"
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
                  setStatus(valor === "" ? "todos" : valor)
                }
                opcoes={opcoes("status", OPCOES_STATUS)}
                placeholder="Status"
                todosRotulo="Todos"
              />
            ),
          },
          {
            id: "tipo",
            rotulo: "Tipo de centro",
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
            id: "obra",
            rotulo: "Obra",
            ocultoPorPadrao: true,
            temValor: obraId !== "",
            onLimpar: () => setObraId(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(obraId)}
                onValoresChange={(valores) => setObraId(juntarSelecao(valores))}
                opcoes={opcoes("obra", opcoesObra)}
                placeholder="Obra"
                todosRotulo="Todas as obras"
                className="max-w-56"
              />
            ),
          },
          {
            id: "nivel",
            rotulo: "Nível",
            ocultoPorPadrao: true,
            temValor: nivel !== "",
            onLimpar: () => setNivel(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(nivel)}
                onValoresChange={(valores) => setNivel(juntarSelecao(valores))}
                opcoes={opcoes("nivel", OPCOES_NIVEL)}
                placeholder="Nível"
                todosRotulo="Todos os níveis"
              />
            ),
          },
        ]}
      />

      {arvore.length === 0 ? (
        <EmptyState
          icone={algumFiltroAtivo ? ListTree : FolderTree}
          titulo={
            algumFiltroAtivo
              ? "Nenhum centro de custo encontrado"
              : "Nenhum centro de custo ainda"
          }
          descricao={
            algumFiltroAtivo
              ? "Ajuste os filtros ou tente outro termo de busca."
              : "Centros nascem das obras e dos centros de sistema. Cadastre uma obra para ver a estrutura aqui."
          }
        />
      ) : (
        <div className="rounded-lg border border-border bg-background py-1 text-corpo">
          {arvore.map((no) => renderNo(no, 0))}
        </div>
      )}

      {podeCriar || podeEditar ? (
        <NoFormDrawer
          aberto={drawerAberto}
          onAbertoChange={setDrawerAberto}
          modo={modo}
          aplicacoes={aplicacoes}
          contas={contas}
        />
      ) : null}

      {podeEditar ? (
        <ConfirmDialog
          aberto={aDesativar !== null}
          onAbertoChange={(aberto) => {
            if (!aberto) setADesativar(null);
          }}
          titulo="Desativar nó"
          descricao={
            aDesativar
              ? `O nó ${aDesativar.nome} fica inativo e some das listas de seleção, mas continua no histórico.`
              : ""
          }
          textoConfirmar="Desativar nó"
          variante="destrutivo"
          onConfirmar={aoDesativar}
        />
      ) : null}

      {podeExcluir ? (
        <ConfirmDialog
          aberto={aExcluir !== null}
          onAbertoChange={(aberto) => {
            if (!aberto) setAExcluir(null);
          }}
          titulo={aExcluir ? TITULO_EXCLUIR_DO_NIVEL[aExcluir.nivel] : ""}
          descricao={
            aExcluir
              ? `${aExcluir.nome} não tem custo nenhum ligado e vai para a lixeira. Dá para restaurar depois.`
              : ""
          }
          textoConfirmar="Excluir"
          variante="destrutivo"
          exigeMotivo
          onConfirmar={aoExcluir}
        />
      ) : null}
    </>
  );
}
