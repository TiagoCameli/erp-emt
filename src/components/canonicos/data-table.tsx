"use client";

import * as React from "react";
import {
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type Cell,
  type Column,
  type ColumnDef,
  type ColumnOrderState,
  type ColumnSizingState,
  type ExpandedState,
  type Header,
  type OnChangeFn,
  type PaginationState,
  type Row,
  type RowData,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  EllipsisVertical,
  FileSpreadsheet,
  FilterX,
  ListFilter,
  LoaderCircle,
  Rows3,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Combobox } from "@/components/canonicos/combobox";
import {
  BlocoFiltros,
  ContextoRotuloFiltro,
  FiltroBusca,
  type PersonalizacaoFiltros,
} from "@/components/canonicos/filter-bar";
import {
  MenuColunas,
  type ColunaAlternavel,
} from "@/components/canonicos/menu-colunas";
import { MenuFiltros } from "@/components/canonicos/menu-filtros";
import { useGrades } from "@/components/canonicos/provedor-grades";
import {
  buscarPreferenciaTabela,
  limparPreferenciaTabela,
  salvarPreferenciaTabela,
} from "@/modules/_shared/preferencias-tabela/actions";
import {
  ALTURA_CABECALHO_MAXIMA,
  ALTURA_CABECALHO_MINIMA,
  ALTURA_LINHA_MAXIMA,
  ALTURA_LINHA_MINIMA,
  PESOS_CABECALHO,
  escreverPreferenciasTabela,
  LARGURA_MAXIMA,
  LARGURA_MINIMA,
  ALTURA_TABELA_MAXIMA,
  ALTURA_TABELA_MINIMA,
  ID_BUSCA_TABELA,
  LARGURA_TABELA_MINIMA,
  lerPreferenciasTabela,
  ordemEfetiva,
  VERSAO_PREFERENCIAS,
} from "@/components/canonicos/preferencias-tabela";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useTelaCelular } from "@/lib/use-tela-celular";
import { DataTableCartoes, papeisDoCartao } from "./data-table-cartoes";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { MoneyText } from "./money-text";
import { Checkbox } from "@/components/ui/checkbox";

declare module "@tanstack/react-table" {
  // Os parâmetros precisam espelhar a declaração original do TanStack.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Alinha cabeçalho e células da coluna à direita (colunas numéricas). */
    alinharDireita?: boolean;
    /** Rótulo curto no menu "Colunas". Sem ele, usa o header quando é texto. */
    rotulo?: string;
    /** Coluna que o usuário não pode esconder (chave do registro, ações). */
    fixa?: boolean;
    /** Nasce escondida: o usuário liga no menu "Colunas" se quiser. */
    ocultaPorPadrao?: boolean;
    /** Some abaixo deste breakpoint, para não estourar scroll horizontal. */
    esconderAte?: Breakpoint;
    /**
     * A célula monta o próprio layout (badge, botão, várias linhas) e não quer o
     * corte padrão por cima. Continua ganhando contenção: sem ela o conteúdo
     * vazava por cima da coluna vizinha, porque quem trazia o `overflow: hidden`
     * era justamente o corte que esta flag desliga.
     */
    naoTruncar?: boolean;
    /**
     * Conteúdo indivisível: dinheiro, data, número, checkbox. Fica em UMA linha e
     * corta com reticências quando não cabe, em vez de quebrar.
     *
     * Existe porque "R$ 100.000,00" partido em duas linhas destrói a leitura de
     * uma coluna de valores alinhada à direita, e a regra 3 do CLAUDE.md pede
     * dinheiro alinhado com tabular-nums. Só o texto quebra.
     */
    atomico?: boolean;
    /**
     * Lugar da coluna no card do celular (ver `papeisDoCartao`). Sem nada, o
     * título é a primeira coluna de texto e o valor a primeira alinhada à
     * direita. `destaque` sobe a coluna para os primeiros campos do card e
     * `oculta` tira a coluna do card (continua na tabela).
     */
    celular?: "titulo" | "valor" | "destaque" | "oculta";
    /**
     * Classe extra na célula desta coluna, por registro: o fundo verde do menor
     * preço no mapa de cotações. Vai na `td`, não no conteúdo, porque o conteúdo
     * mora numa caixa que corta e não pinta a célula inteira.
     */
    classeDaCelula?: (registro: TData) => string | undefined;
    /** Classe extra na célula desta coluna no pé de totais (`rodape`). */
    classeDoRodape?: string;
  }
}

const TAMANHOS_PAGINA = [10, 25, 50, 100] as const;
const TAMANHO_PADRAO = 25;
const MAX_LINHAS_SKELETON = 10;
const ID_COLUNA_ACOES = "__acoes__";
/** Id da coluna do chevron de expansão. Fixo, e fora da personalização do usuário. */
const ID_COLUNA_EXPANSAO = "__expansao__";
const ALTURA_MAXIMA_PADRAO = "calc(100vh - 20rem)";

/**
 * Espera antes de gravar a preferência. Arrastar borda de coluna ou de linha
 * muda o valor a cada pixel: sem isso seria uma chamada de servidor por
 * movimento do mouse.
 */
const ESPERA_GRAVACAO_MS = 400;

/**
 * Passo do teclado na largura da coluna, em px, e o passo do Shift.
 *
 * 8px porque a seta tem que dar para ajuste FINO (chegar em "cabe o texto e mais
 * nada") e 48px porque atravessar 800px de largura de 8 em 8 seriam 100 toques.
 * Ambos batem com o que a mão faz no arraste: um empurrãozinho e um puxão.
 */
const PASSO_LARGURA_TECLADO = 8;
const PASSO_LARGURA_TECLADO_GRANDE = 48;

/**
 * Faixa do GANHO do arraste de largura: quantos pixels a borda da coluna anda NA
 * TELA por pixel somado na largura DECLARADA (ver iniciarArrasteLargura, que mede
 * isso a cada movimento). O gesto divide o passo do mouse pelo ganho, então a
 * faixa é o quanto a largura declarada pode acelerar (4x) ou frear (1/4) para a
 * borda acompanhar o cursor.
 *
 * Existe porque a conta é uma divisão: ganho perto de zero (dragging na borda de
 * uma coluna que quase não move a divisória) jogaria a coluna no máximo em um
 * movimento, e ganho absurdamente alto travaria a coluna. 4x é o teto porque
 * exige contêiner mais de 4 vezes maior que a soma das larguras, que é tabela de
 * três colunas mínimas numa tela larga.
 */
const GANHO_MINIMO = 0.25;
const GANHO_MAXIMO = 4;

/**
 * Perturbação da sonda que mede o ganho no mousedown, em px de largura declarada.
 *
 * 2px é grande o bastante para a medida não virar ruído de subpixel e pequeno o
 * bastante para não aparecer: a sonda escreve a largura, mede a borda e devolve a
 * largura original dentro da MESMA tarefa, e o navegador só pinta no fim dela.
 * Sem a sonda o primeiro movimento do gesto andaria com ganho 1 (sem compensar),
 * e num arraste rápido esse primeiro movimento é um pulo de 40 a 60px, ou seja um
 * atraso permanente de vários pixels entre o cursor e a borda.
 */
const SONDA_GANHO = 2;

/**
 * O arraste de largura em andamento, visto de fora do gesto. Tudo que o gesto usa
 * para trabalhar (largura ao vivo, âncora do mouse, ganho medido, as `th` da
 * coluna) fica fechado dentro dele, e daqui só sai o que o componente precisa:
 * redesenhar a guia quando ela finalmente monta e tirar os ouvintes no desmonte.
 */
interface GestoLargura {
  idColuna: string;
  /** Repõe guia e etiqueta na largura em que o gesto está agora. */
  redesenhar: () => void;
  /** Passa a contar o movimento a partir deste x (ver o segundo mousedown). */
  reancorar: (clienteX: number) => void;
  /** Fecha o gesto: grava a largura onde a mão parou e sai da tela. */
  soltar: () => void;
  /** Tira os ouvintes de janela deste gesto. */
  encerrar: () => void;
}

/**
 * Folga do "ajustar ao conteúdo": o `px-3` dos dois lados da célula (12 + 12).
 * Sem ela a coluna fica exatamente do tamanho do texto e o texto encosta na
 * divisória, o que na tela lê como conteúdo cortado.
 */
const FOLGA_CELULA = 24;

/**
 * Folga extra no cabeçalho de coluna ordenável: o ícone de ordenação (`size-3.5`
 * = 14px) mais o `gap-1` (4px) mais 2 de respiro. O ícone é irmão do texto no
 * botão, então ele não entra na medida do texto, mas ocupa lugar de verdade.
 */
const FOLGA_ICONE_ORDENACAO = 20;

/**
 * Altura natural da linha hoje, em px: o `h-9` do modo automático. NÃO é preset
 * do menu (ver ALTURAS_PRESET); serve de altura de partida do arraste quando não
 * há como medir a linha na tela.
 */
const ALTURA_LINHA_PADRAO = 36;

/**
 * Alturas de linha do menu. "Automática" (null) é o padrão e a única que deixa a
 * linha crescer: as outras valem para TODAS as linhas e clipam o que não couber,
 * que é o ponto de igualar a altura.
 *
 * Cada degrau tem que ser PERCEPTÍVEL ao lado do anterior, senão a pessoa clica
 * em três opções, vê a mesma tabela e conclui que a feature está quebrada. Foi
 * por isso que o preset "Padrão" (36) saiu e não volta: com o mínimo em 34 (a
 * altura do botão de ação da linha, ver ALTURA_LINHA_MINIMA) ele ficava a 2px da
 * Compacta, e numa linha de texto simples rendia exatamente o mesmo que a
 * Automática. Eram três opções desenhando a mesma tabela.
 *
 * O que separa Compacta de Automática não é o pixel, é o clamp: em Lançamentos e
 * em Ordens a célula "Descrição e categoria" tem duas linhas, então a automática
 * rende ~52px e a compacta rende 34px. Compacta é "cabe mais linha na tela".
 */
const ALTURAS_PRESET: { rotulo: string; altura: number | null }[] = [
  { rotulo: "Automática", altura: null },
  // "Compacta" é o mínimo permitido, e o mínimo é a altura do botão de ação da
  // linha (ver ALTURA_LINHA_MINIMA): abaixo disso o `⋮` sai decepado.
  { rotulo: "Compacta", altura: ALTURA_LINHA_MINIMA },
  // 48 e 64: degraus de 14px e 16px, que o olho vê de um para o outro, e ainda
  // longe do máximo de 160 (que já é lista de cards, não tabela).
  { rotulo: "Confortável", altura: 48 },
  { rotulo: "Ampla", altura: 64 },
];

/** Valor do radio no menu de altura: número em px ou "auto". */
function valorAltura(altura: number | null): string {
  return altura === null ? "auto" : String(altura);
}

/** Presa a altura nos limites, como as larguras são presas na leitura. */
function limitarAltura(altura: number): number {
  return Math.min(
    ALTURA_LINHA_MAXIMA,
    Math.max(ALTURA_LINHA_MINIMA, Math.round(altura)),
  );
}

/** Mesma coisa para o cabeçalho, que tem limites próprios (ver a preferência). */
function limitarAlturaCabecalho(altura: number): number {
  return Math.min(
    ALTURA_CABECALHO_MAXIMA,
    Math.max(ALTURA_CABECALHO_MINIMA, Math.round(altura)),
  );
}

/**
 * Alturas de cabeçalho do menu. Mesma ideia dos presets de linha: cada degrau
 * tem que ser perceptível ao lado do anterior. "Automática" é o padrão e a única
 * que deixa o rótulo quebrar em quantas linhas precisar.
 */
const ALTURAS_CABECALHO_PRESET: { rotulo: string; altura: number | null }[] = [
  { rotulo: "Automática", altura: null },
  { rotulo: "Fina", altura: ALTURA_CABECALHO_MINIMA },
  { rotulo: "Média", altura: 44 },
  { rotulo: "Grossa", altura: 64 },
];

/** Rótulos dos pesos, na ordem da lista fechada da preferência. */
const ROTULO_PESO: Record<number, string> = {
  400: "Fino",
  500: "Médio",
  600: "Forte",
  700: "Muito forte",
};

/**
 * A altura fixa das linhas desta tabela, em px, ou `null` na automática.
 *
 * Existe porque quem corta o texto é a CÉLULA, não a tabela: a "Descrição e
 * categoria" precisa saber quantas linhas de texto cabem para quebrar o texto e
 * pôr reticências na última linha que couber (ver `CelulaDescricaoCategoria`). A
 * tabela sabe a altura e não sabe o que a célula desenha; a célula sabe o que
 * desenha e não sabia a altura.
 *
 * `null` fora de uma DataTable é o padrão certo: sem altura fixa, texto inteiro.
 */
const ContextoAlturaLinha = React.createContext<number | null>(null);

/**
 * Altura fixa das linhas da tabela em volta, em px, ou `null` quando a altura é
 * automática (o padrão) e a linha pode crescer com o conteúdo. Para a célula que
 * precisa clipar o próprio conteúdo com o espaço que tem.
 */
export function useAlturaLinhaTabela(): number | null {
  return React.useContext(ContextoAlturaLinha);
}

/**
 * Presa a largura nos limites da coluna. Respeita `minSize`/`maxSize` da coluna
 * quando a tela declarou (a coluna de ações é travada em 52), e cai nos limites
 * gerais quando não declarou. É a MESMA conta que o saneamento da preferência
 * faz na leitura, então nada que sai daqui é descartado ao voltar do banco.
 */
function limitarLargura<TData>(
  coluna: Column<TData, unknown>,
  largura: number,
): number {
  const minima = coluna.columnDef.minSize ?? LARGURA_MINIMA;
  const maxima = coluna.columnDef.maxSize ?? LARGURA_MAXIMA;
  return Math.min(maxima, Math.max(minima, Math.round(largura)));
}

/**
 * A coluna (ou a tabela) está escondida pelo CSS? Olha `display:none` no próprio
 * elemento e em cada ancestral até `limite` (exclusive; `null` vai até o topo).
 *
 * Existe porque visibilidade do TanStack e visibilidade do CSS são duas coisas
 * diferentes: coluna com `meta.esconderAte` continua "visível" para o TanStack
 * (aparece no menu, entra na preferência) e está `display:none` abaixo do
 * breakpoint. Ela mede ZERO, e medida zero viraria o mínimo (60px) gravado na
 * preferência do usuário.
 *
 * Percorre os ancestrais porque contêiner escondido esconde a célula sem que o
 * `getComputedStyle` DELA acuse nada: o `display` computado de um filho de
 * `display:none` continua sendo o dele (`table-cell`), não `none`.
 */
function ocultoPeloCss(
  elemento: HTMLElement,
  limite: HTMLElement | null,
): boolean {
  let no: HTMLElement | null = elemento;
  while (no !== null && no !== limite) {
    if (window.getComputedStyle(no).display === "none") return true;
    no = no.parentElement;
  }
  return false;
}

/**
 * A parte do estado que É a preferência do usuário. Fica fora do componente
 * porque instâncias que dividem o mesmo `idTabela` têm que dividir isto ao vivo
 * (ver ESTADOS_TABELA). Paginação, ordenação e arraste continuam por instância.
 */
interface EstadoTabela {
  visibilidade: VisibilityState;
  ordem: ColumnOrderState;
  larguras: ColumnSizingState;
  filtros: Record<string, boolean>;
  /**
   * `null` = automática: h-9 como altura mínima e a linha cresce com o conteúdo.
   * É obrigatório ser o padrão porque há coluna que renderiza duas linhas
   * (descrição + categoria) e altura fixa esconderia a segunda.
   */
  alturaLinha: number | null;
  /** `null` = automática: min-h-9 e o cabeçalho cresce quando o rótulo quebra. */
  alturaCabecalho: number | null;
  /** `null` = o peso padrão do design (500). */
  pesoCabecalho: number | null;
  /** Ordem dos filtros na barra. Vazio = a da tela. */
  ordemFiltros: string[];
  /** id do filtro -> largura em px. */
  largurasFiltros: Record<string, number>;
  /** Altura da área da tabela em px (rolagem própria). `null` = a da tela. */
  alturaTabela: number | null;
  /** Largura da tabela em % do espaço. `null` = toda. */
  larguraTabela: number | null;
}

/** Tudo que as instâncias de um mesmo `idTabela` compartilham. */
interface EntradaTabela {
  estado: EstadoTabela;
  /** Re-render de cada instância viva (useSyncExternalStore). */
  ouvintes: Set<() => void>;
  /** Instâncias montadas. Ao chegar a zero a entrada é descartada. */
  montadas: number;
  /** Leitura do banco: uma por tabela, não uma por instância. */
  leitura: Promise<string | null> | null;
  hidratada: boolean;
  /** Último JSON a gravar. Só o estado final interessa. */
  pendente: string | null;
  temporizador: ReturnType<typeof setTimeout> | null;
  /**
   * Fila das chamadas de servidor, para save e delete não correrem soltos.
   * `null` = nada no ar, e a próxima chamada sai na hora (ver enfileirar).
   */
  fila: Promise<void> | null;
}

/**
 * Estado de preferência por tabela, compartilhado por todas as instâncias.
 *
 * Existe porque tela pode repartir a MESMA tabela em vários pedaços: a de
 * categorias monta uma DataTable por grupo de insumo, todas com
 * `idTabela="cadastros.categorias"`, de propósito. Com o estado dentro do
 * componente, cada pedaço tinha o seu: ajustar a altura no grupo "Material" não
 * mexia nos outros três (e a promessa é "ajusto um, TODAS as linhas ficam
 * iguais"), e a interação seguinte de um pedaço irmão gravava o estado DELE na
 * mesma chave do banco, apagando em silêncio o ajuste que a pessoa acabou de
 * fazer. Valia para largura, ordem e visibilidade também; a altura só deixou
 * óbvio.
 *
 * Tabela de instância única (as outras ~40 do app) cai no mesmo caminho com um
 * ouvinte só, e a entrada morre quando ela desmonta: comportamento igual ao de
 * antes, estado limpo a cada montagem.
 */
const ESTADOS_TABELA = new Map<string, EntradaTabela>();

function obterEntrada(chave: string, inicial: EstadoTabela): EntradaTabela {
  const existente = ESTADOS_TABELA.get(chave);
  if (existente) return existente;
  const nova: EntradaTabela = {
    estado: inicial,
    ouvintes: new Set(),
    montadas: 0,
    leitura: null,
    hidratada: false,
    pendente: null,
    temporizador: null,
    fila: null,
  };
  ESTADOS_TABELA.set(chave, nova);
  return nova;
}

/** Troca o estado compartilhado e re-renderiza todas as instâncias da tabela. */
function definirEstado(entrada: EntradaTabela, parcial: Partial<EstadoTabela>) {
  entrada.estado = { ...entrada.estado, ...parcial };
  for (const ouvinte of entrada.ouvintes) ouvinte();
}

/**
 * Enfileira uma chamada de servidor atrás da anterior. É o que garante ORDEM
 * entre o save do debounce e o delete do "Restaurar padrão": se o clique cai
 * poucos ms depois do flush ter partido, sem fila o delete pode chegar antes do
 * save e a preferência que a pessoa apagou volta viva no próximo carregamento.
 *
 * CONTRATO de quem entra na fila: a promessa da tarefa só pode resolver DEPOIS
 * de o servidor ter gravado. É disso, e só disso, que a ordem depende: o delete
 * espera o save ter TERMINADO, não ter partido. Se algum dia
 * `salvarPreferenciaTabela` virar fire-and-forget (devolver antes de gravar), a
 * garantia cai em silêncio e o teste continua VERDE, porque no teste é o mock que
 * decide quando resolve. O teste guarda a fila; este comentário guarda o
 * contrato.
 */
function enfileirar(entrada: EntradaTabela, tarefa: () => Promise<void>) {
  const anterior = entrada.fila;
  // Fila vazia dispara AGORA, nem um microtask de espera: em `pagehide` cada
  // volta do event loop é uma chance de a aba morrer antes da chamada sair.
  //
  // O try/catch é a rede para throw SÍNCRONO: Server Action devolve promessa, mas
  // se um dia a tarefa estourar na cara (mock, wrapper, erro de digitação), o
  // `.catch` abaixo receberia undefined e viraria TypeError. Aqui esse caminho é
  // justo o do `pagehide`, com a aba morrendo, onde ninguém vê o erro.
  let emVoo: Promise<void>;
  if (anterior === null) {
    try {
      emVoo = Promise.resolve(tarefa());
    } catch {
      // Nem saiu do chão: a fila segue como se a tarefa tivesse terminado.
      emVoo = Promise.resolve();
    }
  } else {
    emVoo = anterior.then(tarefa, tarefa);
  }
  // Falha de gravação não pode travar a fila nem virar unhandled rejection: a
  // preferência é conforto, e a Server Action já loga o erro no servidor.
  const encerrada: Promise<void> = emVoo
    .catch(() => undefined)
    .then(() => {
      // Só a última da fila libera, senão a próxima acha a fila vazia e atropela
      // uma tarefa que ainda está no ar.
      if (entrada.fila === encerrada) entrada.fila = null;
    });
  entrada.fila = encerrada;
}

function descartarPendente(entrada: EntradaTabela) {
  if (entrada.temporizador !== null) {
    clearTimeout(entrada.temporizador);
    entrada.temporizador = null;
  }
  entrada.pendente = null;
}

/** Manda agora o que estava esperando o debounce. Nada pendente, nada a fazer. */
function enviarPendente(entrada: EntradaTabela, idTabela: string | undefined) {
  const json = entrada.pendente;
  descartarPendente(entrada);
  if (json === null || idTabela === undefined) return;
  enfileirar(entrada, () => salvarPreferenciaTabela(idTabela, json));
}

/**
 * Zera o estado compartilhado de todas as tabelas. Existe para o teste: sem isto
 * um caso herdaria a altura do caso anterior e o fantasma custa uma tarde. Em
 * produção a entrada já morre sozinha quando a última instância desmonta.
 */
export function limparEstadosTabelaParaTeste() {
  for (const entrada of ESTADOS_TABELA.values()) descartarPendente(entrada);
  ESTADOS_TABELA.clear();
}

/** Breakpoints em que uma coluna secundária pode sumir. */
type Breakpoint = "sm" | "md" | "lg" | "xl";

/** Classes de breakpoint. Strings completas, senão o Tailwind não gera. */
const CLASSES_ESCONDER: Record<Breakpoint, string> = {
  sm: "hidden sm:table-cell",
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
};

/** Id da coluna de checkbox. Fixo, e fora da personalização do usuário. */
const ID_COLUNA_SELECAO = "__selecao__";

export interface SelecaoDataTable<TData> {
  /** Chave estável da linha. */
  idDaLinha: (linha: TData) => string;
  selecionados: string[];
  onSelecionadosChange: (ids: string[]) => void;
  /**
   * Desabilita o checkbox de certas linhas. A tela de lançamentos NÃO usa: linha
   * cinza sem explicação vira charada, e quem diz o que entrou e o que foi pulado
   * é a confirmação antes e o resumo depois.
   */
  habilitada?: (linha: TData) => boolean;
}

/**
 * Coluna do chevron que abre e fecha a linha expandida, prependada só quando a
 * prop `linhaExpandida` existe. Como a de seleção, fica fora da personalização:
 * esconder o chevron por preferência deixaria o detalhe da linha sem porta.
 *
 * O clique no chevron não dispara o `onRowClick`: abrir o detalhe embutido e
 * abrir o drawer são dois gestos diferentes na mesma linha.
 */
function colunaExpansao<TData>(): ColumnDef<TData, unknown> {
  return {
    id: ID_COLUNA_EXPANSAO,
    enableHiding: false,
    enableResizing: false,
    enableSorting: false,
    size: 36,
    minSize: 36,
    maxSize: 36,
    meta: { fixa: true, naoTruncar: true },
    header: () => <span className="sr-only">Expandir</span>,
    cell: ({ row }) => {
      // Linha que `podeExpandir` recusou: célula vazia, sem botão que não abre nada.
      if (!row.getCanExpand()) return null;
      const aberta = row.getIsExpanded();
      return (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-expanded={aberta}
          aria-label={aberta ? "Recolher detalhes" : "Expandir detalhes"}
          className="text-muted-foreground hover:text-foreground"
          onClick={(evento) => {
            evento.stopPropagation();
            row.toggleExpanded();
          }}
          onKeyDown={(evento) => evento.stopPropagation()}
        >
          {aberta ? <ChevronDown /> : <ChevronRight />}
        </Button>
      );
    },
  };
}

/**
 * Célula da coluna que carrega a árvore no modo `subLinhas`: recuo por
 * profundidade e chevron de abrir/fechar, para a tela montar a própria coluna
 * (a árvore não impõe uma coluna fixa como o `colunaExpansao`, porque o recuo
 * faz sentido dentro da coluna de código/descrição, não numa coluna à parte).
 *
 * Sem filhos (`linha.getCanExpand()` falso) o chevron vira um espaço vazio do
 * mesmo tamanho: sem isso, o texto da linha folha ficaria desalinhado do texto
 * da linha com filhos, um rasteiro à esquerda do outro.
 *
 * `stopPropagation` no clique e no teclado, do mesmo jeito que o chevron da
 * linha expandida: abrir/fechar galho é um gesto diferente do `onRowClick`.
 */
export function CelulaArvore<TData>({
  linha,
  children,
}: {
  linha: Row<TData>;
  children: React.ReactNode;
}) {
  const podeExpandir = linha.getCanExpand();
  const aberta = linha.getIsExpanded();
  return (
    <div
      className="flex min-w-0 items-center gap-1"
      style={{ paddingLeft: `${linha.depth}rem` }}
    >
      {podeExpandir ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-expanded={aberta}
          aria-label={aberta ? "Recolher" : "Expandir"}
          className="text-muted-foreground hover:text-foreground shrink-0"
          onClick={(evento) => {
            evento.stopPropagation();
            linha.toggleExpanded();
          }}
          onKeyDown={(evento) => evento.stopPropagation()}
        >
          {aberta ? <ChevronDown /> : <ChevronRight />}
        </Button>
      ) : (
        <span aria-hidden="true" className="size-8 shrink-0" />
      )}
      <span className="min-w-0 truncate">{children}</span>
    </div>
  );
}

/**
 * Coluna de checkbox, prependada só quando a prop `selecao` existe.
 *
 * Fica FORA da personalização (não entra no menu "Colunas", não reordena, não
 * redimensiona): esconder o checkbox por preferência deixaria a barra de lote sem
 * como marcar nada, e o usuário sem entender por quê.
 */
function colunaSelecao<TData>(
  selecao: SelecaoDataTable<TData>,
  linhasDaPagina: TData[],
): ColumnDef<TData, unknown> {
  const idsDaPagina = linhasDaPagina
    .filter((linha) => selecao.habilitada?.(linha) ?? true)
    .map(selecao.idDaLinha);
  const marcados = new Set(selecao.selecionados);
  const todosDaPagina =
    idsDaPagina.length > 0 && idsDaPagina.every((id) => marcados.has(id));

  return {
    id: ID_COLUNA_SELECAO,
    enableHiding: false,
    enableResizing: false,
    enableSorting: false,
    size: 44,
    header: () => (
      <Checkbox
        checked={todosDaPagina}
        aria-label="Selecionar todos desta página"
        onCheckedChange={() => {
          if (todosDaPagina) {
            // Só a página sai. Seleção feita em outra página é preservada.
            const daPagina = new Set(idsDaPagina);
            selecao.onSelecionadosChange(
              selecao.selecionados.filter((id) => !daPagina.has(id)),
            );
            return;
          }
          selecao.onSelecionadosChange([
            ...new Set([...selecao.selecionados, ...idsDaPagina]),
          ]);
        }}
      />
    ),
    cell: ({ row }) => {
      const linha = row.original;
      if (!(selecao.habilitada?.(linha) ?? true)) return null;
      const id = selecao.idDaLinha(linha);
      const marcado = marcados.has(id);
      return (
        <Checkbox
          checked={marcado}
          aria-label={`Selecionar ${id}`}
          // Sem isto, marcar o checkbox dispara o onRowClick da linha e navega
          // para o detalhe no meio da seleção.
          onClick={(evento) => evento.stopPropagation()}
          onCheckedChange={() => {
            selecao.onSelecionadosChange(
              marcado
                ? selecao.selecionados.filter((outro) => outro !== id)
                : [...selecao.selecionados, id],
            );
          }}
        />
      );
    },
  };
}

export interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  /** Total de registros no servidor. Junto com onPaginationChange ativa o modo server-side. */
  total?: number;
  /** Página atual (base 0). Obrigatório no modo server-side. */
  pageIndex?: number;
  /** Tamanho da página. Padrão 25. */
  pageSize?: number;
  /** Recebe a nova paginação. Junto com total ativa o modo server-side. */
  onPaginationChange?: (paginacao: PaginationState) => void;
  /**
   * Limpa TODOS os filtros da tela numa única escrita. Obrigatório em tela cujos
   * filtros vivem na URL (ver limparFiltros). Sem ele, o botão cai no laço por
   * filtro, que só está correto para filtro em estado local ou de sessão.
   */
  onLimparFiltros?: () => void;
  /** Ordenação controlada (use junto com onSortingChange). */
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;
  /** Id da coluna usada na busca local (apenas modo client-side). */
  searchKey?: string;
  searchPlaceholder?: string;
  onRowClick?: (registro: TData) => void;
  /** Conteúdo exibido quando não há registros. */
  emptyState?: React.ReactNode;
  isLoading?: boolean;
  /**
   * Linha de totais no pé da tabela, por id de coluna.
   *
   * Mapa (e não uma linha pronta) porque esta tabela deixa o usuário esconder e
   * reordenar coluna: com posição fixa, o total apareceria embaixo da coluna
   * errada assim que alguém mexesse. Aqui cada total é preso ao id da sua coluna
   * e acompanha, e o alinhamento à direita vem do mesmo `meta.alinharDireita` que
   * as células usam.
   *
   * Some junto com o corpo quando não há linha: total de nada é ruído.
   */
  rodape?: Record<string, React.ReactNode>;
  /**
   * Quando presente, exibe o botão "Exportar Excel" acima da tabela, junto dos
   * menus Filtros/Altura/Colunas.
   *
   * Nenhuma tela usa: em Lançamentos a exportação foi para as ações do cabeçalho,
   * ao lado de "Novo lançamento", porque na barra da tabela o botão passa por
   * mais um menu de tabela e não é achado (aconteceu, em 13/08/2026). Ação da
   * página vive no cabeçalho. Antes de usar isto numa tela nova, considere o
   * `BotaoExportarLancamentos` como modelo.
   */
  exportar?: () => void;
  /**
   * Exportação em andamento: o botão vira spinner e não aceita clique. Gerar a
   * planilha é uma ida ao servidor, e sem isso o botão fica igual ao de sempre
   * enquanto nada acontece na tela, convidando ao segundo clique.
   */
  exportando?: boolean;
  /**
   * Liga a personalização da tabela pelo usuário (menu "Colunas", arrastar a
   * borda do cabeçalho para redimensionar, arrastar o cabeçalho para reordenar)
   * e a memória disso no navegador. O id identifica a tabela na memória:
   * use o recurso da tela, ex. "compras.ordens". Sem ele a tabela se comporta
   * como sempre — é o que mantém as outras listagens do app intactas.
   */
  idTabela?: string;
  /**
   * Não é mais necessário: a preferência é gravada em `auth.uid()` pelo banco, e
   * a RLS já garante que ninguém lê nem escreve a do outro. Mantido só para as
   * telas que ainda passam, e ignorado.
   *
   * @deprecated
   */
  idUsuario?: string;
  /** Cabeçalho fixo ao rolar. A tabela ganha rolagem própria (ver alturaMaxima). */
  cabecalhoFixo?: boolean;
  /** Altura máxima da área de rolagem quando cabecalhoFixo. Padrão: sobra da viewport. */
  alturaMaxima?: string;
  /** Filtros e busca da listagem, na mesma barra dos botões da tabela. */
  toolbar?: React.ReactNode;
  /**
   * Liga a seleção de linha por checkbox. **Opt-in**: sem esta prop a tabela não
   * renderiza checkbox nenhum, e é isso que mantém as outras listagens do app
   * exatamente como sempre foram.
   *
   * O estado da seleção mora em QUEM CHAMA, de propósito: só a tela sabe o que é
   * elegível e o que fazer com o que está marcado.
   */
  selecao?: SelecaoDataTable<TData>;
  /**
   * Ações secundárias da linha, num menu "..." na última coluna. Devolva
   * DropdownMenuItem (de @/components/ui/dropdown-menu). Clique no menu não
   * dispara o onRowClick.
   */
  acoesLinha?: (registro: TData) => React.ReactNode;
  /**
   * Filtros da listagem que o usuário pode mostrar ou esconder, com a escolha
   * guardada junto das colunas. Passe por aqui em vez de `toolbar` para o filtro
   * entrar no menu "Filtros".
   */
  filtros?: FiltroConfiguravel[];
  /**
   * Liga a linha expandida: um chevron na primeira coluna abre, logo abaixo da
   * linha, o que esta função devolver, ocupando a largura toda da tabela.
   * **Opt-in**: sem esta prop não há chevron nem linha extra, e as outras
   * listagens ficam exatamente como sempre foram.
   *
   * O clique na linha continua sendo o `onRowClick` (o drawer de detalhe); só o
   * chevron expande. Use junto com `idDaLinha`, para a linha aberta continuar
   * aberta quando o filtro ou a ordenação mudam a posição dela.
   */
  linhaExpandida?: (registro: TData) => React.ReactNode;
  /**
   * Quais linhas têm o que expandir, quando não são todas (só a subconta de
   * investimentos, em Contas bancárias). Recusada, a linha fica sem chevron.
   * Sem esta prop, toda linha expande, como sempre foi. Só vale com
   * `linhaExpandida`.
   */
  podeExpandir?: (registro: TData) => boolean;
  /**
   * Chave estável da linha. Sem ela, o TanStack identifica a linha pela posição
   * no array `data`, e filtrar na tela (que troca o array) faria a linha aberta
   * passar a ser outra.
   */
  idDaLinha?: (registro: TData) => string;
  /**
   * Liga o modo árvore: devolve os filhos de um registro (`getSubRows` do
   * TanStack). Todas as linhas nascem abertas, a ordenação fica desligada
   * (misturaria filho de pai diferente) e a paginação some: a tabela mostra a
   * árvore inteira. A barra ganha o botão "Recolher tudo"/"Expandir tudo"
   * (`table.toggleAllRowsExpanded`). Enquanto a busca (`searchKey`) tiver
   * texto, toda linha fica aberta, e a linha que casa mantém os ancestrais
   * visíveis (`filterFromLeafRows`).
   *
   * A pintura de cada célula (recuo e chevron) é o `CelulaArvore` exportado
   * por este módulo; a tela escolhe em qual coluna ele entra.
   *
   * **Incompatível** com `linhaExpandida` e com `selecao` (concorrem pelo
   * mesmo lugar, o chevron/checkbox da primeira coluna) e com o modo servidor
   * (`total`/`onPaginationChange`): a combinação lança erro.
   */
  subLinhas?: (registro: TData) => TData[] | undefined;
  /**
   * Faz a árvore nascer recolhida, só com as linhas de topo à vista; o
   * "Expandir tudo" e o chevron de cada linha abrem o galho. **Opt-in**: sem
   * esta prop a árvore nasce aberta, como sempre foi. Só vale com `subLinhas`.
   * A busca continua abrindo tudo enquanto tiver texto.
   */
  arvoreRecolhida?: boolean;
  /**
   * Mostra todas as linhas, sem paginação nem a barra "1 a 25 de N". É o modo
   * dos relatórios: o DRE ou o aging cortado na linha 25 esconderia o total
   * que a pessoa veio ler. **Opt-in**; não combina com paginação no servidor.
   */
  semPaginacao?: boolean;
  /**
   * Classe extra na linha, para destacar subtotal e resultado de relatório
   * (fundo `bg-surface`, borda de cima). Só pinta a linha: o negrito de cada
   * valor continua sendo da célula, que é quem sabe o que é número.
   */
  classeDaLinha?: (registro: TData) => string | undefined;
  /**
   * Linha que ocupa a largura toda da tabela, numa célula só: título de seção
   * ("RECEITAS"), nota, linha de "nenhum lançamento". Devolva o conteúdo para
   * essas linhas e `null`/`undefined` para as linhas comuns. Ela não tem
   * colunas, então esconder, reordenar ou alargar coluna não a desmonta.
   */
  linhaInteira?: (registro: TData) => React.ReactNode | null | undefined;
}

/** Um filtro que o usuário pode ligar ou desligar no menu "Filtros". */
export interface FiltroConfiguravel {
  /** Identificador estável, usado na preferência salva (ex. "status"). */
  id: string;
  /** Nome no menu. */
  rotulo: string;
  elemento: React.ReactNode;
  /** Filtro que não pode ser escondido (ex. a busca principal da tela). */
  fixo?: boolean;
  /**
   * Nasce escondido: o usuário liga no menu "Filtros" se quiser. É o padrão de
   * todo filtro secundário, porque doze filtros abertos de uma vez é uma parede,
   * não uma ferramenta. Ignorado quando `fixo`.
   */
  ocultoPorPadrao?: boolean;
  /** Tem valor escolhido agora? Usado para limpar ao esconder. */
  temValor?: boolean;
  /** Chamado quando o filtro é escondido com valor, para não filtrar às cegas. */
  onLimpar?: () => void;
}

/**
 * Classes do rótulo do cabeçalho. O rótulo QUEBRA em várias linhas em vez de ser
 * cortado com "…", porque é uma ou duas palavras: cortar esconde qual coluna a
 * pessoa está lendo, e "Mês de referê…" é pior que duas linhas.
 *
 * `whitespace-normal` desfaz o `whitespace-nowrap` que a `TableHead` do shadcn
 * fixa e que é herdado. `break-words` corta palavra que não cabe sozinha na
 * coluna (nome de centro de custo colado, por exemplo). `min-w-0` é o que deixa
 * o span encolher dentro do flex do botão de ordenação: sem ele, item de flex tem
 * largura mínima igual ao conteúdo e a caixa cresceria por cima da coluna vizinha
 * em vez de quebrar.
 *
 * Com altura de cabeçalho definida pela pessoa, o que não couber é clipado pelo
 * `overflow-hidden` da própria `th` (mesma regra das linhas com altura fixa).
 */
const CLASSES_ROTULO = "min-w-0 whitespace-normal break-words";

/**
 * Peso escolhido -> classe do Tailwind. Mapa fixo, e não `font-[${peso}]`: classe
 * montada em tempo de execução não existe no CSS gerado (o Tailwind varre o fonte
 * estaticamente), então o peso simplesmente não aplicaria.
 */
const CLASSES_PESO: Record<number, string> = {
  400: "font-normal",
  500: "font-medium",
  600: "font-semibold",
  700: "font-bold",
};

function IconeOrdenacao({ direcao }: { direcao: false | "asc" | "desc" }) {
  if (direcao === "asc") return <ArrowUp className="size-3.5 shrink-0" />;
  if (direcao === "desc") return <ArrowDown className="size-3.5 shrink-0" />;
  return <ArrowUpDown className="size-3.5 shrink-0 text-muted-foreground" />;
}

/**
 * Menu "Altura": escolhe a altura de todas as linhas por preset. Existe além do
 * arraste porque arrastar não funciona no teclado, e porque é a saída de quem
 * clipou o conteúdo e quer a altura automática de volta.
 */
function MenuAltura({
  altura,
  onEscolher,
  alturaCabecalho,
  onEscolherCabecalho,
  peso,
  onEscolherPeso,
}: {
  altura: number | null;
  onEscolher: (altura: number | null) => void;
  alturaCabecalho: number | null;
  onEscolherCabecalho: (altura: number | null) => void;
  peso: number | null;
  onEscolherPeso: (peso: number | null) => void;
}) {
  const ehPreset = ALTURAS_PRESET.some((preset) => preset.altura === altura);
  const ehPresetCabecalho = ALTURAS_CABECALHO_PRESET.some(
    (preset) => preset.altura === alturaCabecalho,
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Rows3 />
          Altura
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-legenda text-muted-foreground">
          Altura das linhas
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          // Nome no grupo: são três grupos de rádio no mesmo menu, e sem isso o
          // leitor de tela anuncia "Automática" três vezes sem dizer de quê.
          aria-label="Altura das linhas"
          value={valorAltura(altura)}
          onValueChange={(valor) =>
            onEscolher(valor === "auto" ? null : Number(valor))
          }
        >
          {ALTURAS_PRESET.map((preset) => (
            <DropdownMenuRadioItem
              key={valorAltura(preset.altura)}
              value={valorAltura(preset.altura)}
              className="text-detalhe"
            >
              {preset.rotulo}
              {preset.altura !== null ? (
                <span className="ml-auto text-legenda text-muted-foreground tabular-nums">
                  {preset.altura} px
                </span>
              ) : null}
            </DropdownMenuRadioItem>
          ))}
          {/* Altura que veio do arraste: entra no menu para a pessoa ver onde
              está, e some quando ela escolhe um preset. */}
          {!ehPreset && altura !== null ? (
            <DropdownMenuRadioItem
              value={valorAltura(altura)}
              className="text-detalhe"
            >
              Personalizada
              <span className="ml-auto text-legenda text-muted-foreground tabular-nums">
                {altura} px
              </span>
            </DropdownMenuRadioItem>
          ) : null}
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-legenda text-muted-foreground">
          Altura do cabeçalho
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          aria-label="Altura do cabeçalho"
          value={valorAltura(alturaCabecalho)}
          onValueChange={(valor) =>
            onEscolherCabecalho(valor === "auto" ? null : Number(valor))
          }
        >
          {ALTURAS_CABECALHO_PRESET.map((preset) => (
            <DropdownMenuRadioItem
              key={valorAltura(preset.altura)}
              value={valorAltura(preset.altura)}
              className="text-detalhe"
            >
              {preset.rotulo}
              {preset.altura !== null ? (
                <span className="ml-auto text-legenda text-muted-foreground tabular-nums">
                  {preset.altura} px
                </span>
              ) : null}
            </DropdownMenuRadioItem>
          ))}
          {/* Mesma ideia da linha: altura vinda do arraste aparece aqui. */}
          {!ehPresetCabecalho && alturaCabecalho !== null ? (
            <DropdownMenuRadioItem
              value={valorAltura(alturaCabecalho)}
              className="text-detalhe"
            >
              Personalizada
              <span className="ml-auto text-legenda text-muted-foreground tabular-nums">
                {alturaCabecalho} px
              </span>
            </DropdownMenuRadioItem>
          ) : null}
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-legenda text-muted-foreground">
          Peso do rótulo
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          aria-label="Peso do rótulo"
          // "padrao" e não o número: sem escolha, quem manda é o design, e gravar
          // 500 explicitamente faria a preferência mudar sozinha se o padrão
          // mudar um dia.
          value={peso === null ? "padrao" : String(peso)}
          onValueChange={(valor) =>
            onEscolherPeso(valor === "padrao" ? null : Number(valor))
          }
        >
          <DropdownMenuRadioItem value="padrao" className="text-detalhe">
            Padrão
          </DropdownMenuRadioItem>
          {PESOS_CABECALHO.map((valor) => (
            <DropdownMenuRadioItem
              key={valor}
              value={String(valor)}
              className="text-detalhe"
            >
              {ROTULO_PESO[valor]}
              <span className="ml-auto text-legenda text-muted-foreground tabular-nums">
                {valor}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Rótulo da coluna no menu "Colunas": meta.rotulo, senão o header textual. */
function rotuloColuna(
  id: string,
  header: unknown,
  meta: { rotulo?: string } | undefined,
): string {
  if (meta?.rotulo) return meta.rotulo;
  if (typeof header === "string") return header;
  return id;
}

/**
 * Line-height do texto da célula, em px: `text-detalhe` é 13/20. Ver
 * `--text-detalhe--line-height` em globals.css — mexer no token lá obriga a
 * mexer aqui.
 *
 * É número em JS, e não conta em CSS, porque `-webkit-line-clamp` só aceita
 * inteiro e o número de linhas precisa existir antes de o navegador desenhar.
 */
const ALTURA_LINHA_TEXTO = 20;

/**
 * Quantas linhas de texto cabem numa linha de tabela de `altura` px. Nunca menos
 * de uma: a linha fina demais para duas (a Compacta, 34px) volta a ser uma linha
 * com reticências. Sobra é ignorada de propósito — 3,4 linhas rendem 3, porque a
 * quarta cortada pela metade é justo o que a altura fixa não pode mostrar.
 */
export function linhasNaAltura(altura: number): number {
  return Math.max(1, Math.floor(altura / ALTURA_LINHA_TEXTO));
}

/**
 * Corte multilinha com reticências na última linha. É `-webkit-line-clamp`
 * porque é o único corte com reticências que funciona em várias linhas (o
 * `text-overflow` só sabe cortar uma linha que não quebra) e porque ele corta
 * ENTRE linhas, nunca no meio da letra.
 *
 * Sai em style, e não em classe do Tailwind (`line-clamp-3`), porque o número de
 * linhas é calculado em runtime: a altura pode ser qualquer valor entre 34 e 160
 * pelo arraste, e classe do Tailwind precisa existir literal no fonte.
 */
export function corteEmLinhas(linhas: number): React.CSSProperties {
  return {
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: linhas,
    overflow: "hidden",
  };
}

/** Texto do title (tooltip nativo) quando o conteúdo da célula é texto puro. */
function tituloDaCelula<TData>(
  celula: Cell<TData, unknown>,
): string | undefined {
  if (celula.column.columnDef.meta?.naoTruncar === true) return undefined;
  const valor = celula.getValue();
  if (typeof valor === "string" && valor.trim() !== "") return valor;
  if (typeof valor === "number") return String(valor);
  return undefined;
}

/**
 * Tabela canônica do ERP: densa, com ordenação, busca local opcional,
 * paginação client-side ou server-side, export Excel opcional e, quando a tela
 * passa `idTabela`, personalização pelo usuário (colunas, largura, ordem)
 * lembrada no navegador. Nenhuma listagem do app monta tabela fora daqui.
 */
export function DataTable<TData>({
  columns,
  data,
  total,
  pageIndex,
  pageSize,
  onPaginationChange,
  sorting,
  onSortingChange,
  onLimparFiltros,
  searchKey,
  searchPlaceholder,
  onRowClick,
  emptyState,
  isLoading = false,
  rodape,
  exportar,
  exportando = false,
  idTabela,
  cabecalhoFixo = false,
  alturaMaxima,
  toolbar,
  acoesLinha,
  filtros,
  selecao,
  linhaExpandida,
  podeExpandir,
  idDaLinha,
  subLinhas,
  arvoreRecolhida,
  semPaginacao,
  classeDaLinha,
  linhaInteira,
}: DataTableProps<TData>) {
  const modoServidor = total !== undefined && onPaginationChange !== undefined;
  const personalizavel = idTabela !== undefined;
  const arvoreAtiva = subLinhas !== undefined;
  /** Árvore e relatório mostram tudo: sem modelo de página nem barra de páginas. */
  const semPaginas = arvoreAtiva || semPaginacao === true;
  /**
   * No celular a lista vira cards e os filtros vão para uma gaveta. A árvore
   * fica de fora: recuo de pai e filho é o que ela comunica, e card não tem
   * como mostrar isso.
   */
  const celular = useTelaCelular();
  const cartoesLigados = !arvoreAtiva;
  const soCartoes = cartoesLigados && celular === true;
  const [filtrosAbertos, setFiltrosAbertos] = React.useState(false);

  if (arvoreAtiva && (linhaExpandida !== undefined || selecao !== undefined)) {
    throw new Error(
      "DataTable: subLinhas não combina com linhaExpandida nem selecao",
    );
  }
  if (arvoreAtiva && modoServidor) {
    throw new Error(
      "DataTable: subLinhas não combina com paginação no servidor",
    );
  }
  if (semPaginacao && modoServidor) {
    throw new Error(
      "DataTable: semPaginacao não combina com paginação no servidor",
    );
  }

  const colunasComAcoes = React.useMemo<ColumnDef<TData, unknown>[]>(() => {
    if (!acoesLinha) return columns;
    return [
      ...columns,
      {
        id: ID_COLUNA_ACOES,
        header: () => <span className="sr-only">Ações</span>,
        size: 52,
        minSize: 52,
        maxSize: 52,
        enableSorting: false,
        enableResizing: false,
        meta: { fixa: true, naoTruncar: true, alinharDireita: true },
        cell: ({ row }) => (
          <div
            className="flex justify-end"
            onClick={(evento) => evento.stopPropagation()}
            onKeyDown={(evento) => evento.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Ações"
                >
                  <EllipsisVertical />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {acoesLinha(row.original)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ];
  }, [columns, acoesLinha]);

  const idsColunas = React.useMemo(
    () =>
      colunasComAcoes.map((coluna, indice) => {
        const comAccessor = coluna as { accessorKey?: string; id?: string };
        return comAccessor.id ?? comAccessor.accessorKey ?? String(indice);
      }),
    [colunasComAcoes],
  );

  const visibilidadePadrao = React.useMemo<VisibilityState>(() => {
    const padrao: VisibilityState = {};
    colunasComAcoes.forEach((coluna, indice) => {
      if (coluna.meta?.ocultaPorPadrao === true) {
        padrao[idsColunas[indice]] = false;
      }
    });
    return padrao;
  }, [colunasComAcoes, idsColunas]);

  const [paginacaoInterna, setPaginacaoInterna] =
    React.useState<PaginationState>({
      pageIndex: pageIndex ?? 0,
      pageSize: pageSize ?? TAMANHO_PADRAO,
    });
  const [ordenacaoInterna, setOrdenacaoInterna] = React.useState<SortingState>(
    sorting ?? [],
  );
  // Chave do estado de preferência. Com `idTabela`, TODAS as instâncias da mesma
  // tabela caem na mesma entrada e mudam juntas (é o conserto da tela repartida
  // em grupos, ver ESTADOS_TABELA). Sem `idTabela`, cada instância fica sozinha
  // na sua chave e a tabela se comporta exatamente como antes.
  const chaveLocal = React.useId();
  const chaveEstado = idTabela ?? chaveLocal;

  /**
   * Snapshot padrão desta instância: o que a tabela mostra enquanto a entrada
   * compartilhada não existe, e a semente dela quando nascer.
   *
   * Em `useState` e não em `useMemo` de propósito, por dois motivos que andam
   * juntos. Primeiro, `useSyncExternalStore` exige que o snapshot tenha
   * identidade ESTÁVEL: objeto novo a cada render faz o React acusar
   * "getSnapshot should be cached" e re-renderizar em loop. Segundo, isto entra
   * nas dependências de `assinarEstado`, e um `useMemo` sobre
   * `visibilidadePadrao` (que descende de `acoesLinha`, arrow inline no JSX de
   * várias telas) ganha identidade nova a cada render do PAI: o React
   * desinscrevia e reinscrevia o ouvinte de graça. O padrão da tela não muda em
   * runtime, então congelar na montagem é correto.
   */
  const [estadoInicial] = React.useState<EstadoTabela>(() => ({
    visibilidade: visibilidadePadrao,
    ordem: [],
    larguras: {},
    filtros: {},
    alturaLinha: null,
    alturaCabecalho: null,
    pesoCabecalho: null,
    ordemFiltros: [],
    largurasFiltros: {},
    alturaTabela: null,
    larguraTabela: null,
  }));

  const assinarEstado = React.useCallback(
    (aoMudar: () => void) => {
      // A entrada nasce AQUI, dentro de um efeito, e não no getSnapshot: o React
      // pode jogar um render no lixo, e mutar mapa de módulo em tempo de render é
      // exatamente o que morde num projeto com React Compiler.
      const entrada = obterEntrada(chaveEstado, estadoInicial);
      entrada.ouvintes.add(aoMudar);
      return () => {
        entrada.ouvintes.delete(aoMudar);
      };
    },
    [chaveEstado, estadoInicial],
  );

  const {
    visibilidade,
    ordem: ordemColunas,
    larguras,
    filtros: filtrosVisiveis,
    alturaLinha,
    alturaCabecalho,
    pesoCabecalho,
    ordemFiltros,
    largurasFiltros,
    alturaTabela,
    larguraTabela,
  } = React.useSyncExternalStore(
    assinarEstado,
    // Só leitura, nunca criação: chave que ainda não existe cai no snapshot
    // padrão (estável), e quem cria a entrada é a assinatura ou a primeira
    // mudança de preferência.
    () => ESTADOS_TABELA.get(chaveEstado)?.estado ?? estadoInicial,
    () => estadoInicial,
  );

  /** Muda a preferência compartilhada. Devolve a entrada, para quem vai gravar. */
  const mudarEstado = React.useCallback(
    (parcial: Partial<EstadoTabela>) => {
      const entrada = obterEntrada(chaveEstado, estadoInicial);
      definirEstado(entrada, parcial);
      return entrada;
    },
    [chaveEstado, estadoInicial],
  );

  const idsFiltros = React.useMemo(
    () => (filtros ?? []).map((filtro) => filtro.id),
    [filtros],
  );

  // Padrão da tela: só os filtros marcados `ocultoPorPadrao` nascem escondidos.
  // `filtrosVisiveis` guarda apenas o que o usuário mudou, então restaurar o
  // padrão é esvaziar o mapa, sem precisar reescrever a escolha da tela.
  const filtrosOcultosPadrao = React.useMemo<Record<string, boolean>>(() => {
    const padrao: Record<string, boolean> = {};
    for (const filtro of filtros ?? []) {
      if (filtro.ocultoPorPadrao === true && filtro.fixo !== true) {
        padrao[filtro.id] = false;
      }
    }
    return padrao;
  }, [filtros]);

  const [arrastando, setArrastando] = React.useState<string | null>(null);
  /** Arraste de altura em andamento: qual linha, de onde partiu e de qual altura. */
  const [arrasteAltura, setArrasteAltura] = React.useState<{
    /** Qual faixa está sendo arrastada: uma linha qualquer, ou o cabeçalho. */
    alvo: "linha" | "cabecalho";
    idLinha: string;
    clienteY: number;
    alturaBase: number;
  } | null>(null);
  /**
   * Arraste de largura em andamento, só o que a RENDERIZAÇÃO precisa saber: qual
   * coluna pintar de âmbar, o cursor da tabela e a existência da guia. O gesto em
   * si (largura ao vivo, âncora, ganho) mora em ref e não aqui, senão a tabela
   * inteira re-renderizava por pixel.
   */
  const [arrasteLargura, setArrasteLargura] = React.useState<{
    idColuna: string;
  } | null>(null);

  const refTabela = React.useRef<HTMLTableElement | null>(null);
  const refGuia = React.useRef<HTMLDivElement | null>(null);
  const refRotuloGuia = React.useRef<HTMLSpanElement | null>(null);
  /**
   * O gesto de largura vivo. Fica em ref porque quem passa a escutar a janela é o
   * PRÓPRIO mousedown (ver iniciarArrasteLargura): ref é o que já está lá na hora
   * do clique, sem esperar renderização nem efeito.
   */
  const refGesto = React.useRef<GestoLargura | null>(null);

  function filtroVisivel(id: string): boolean {
    // Filtro preenchido aparece sempre, mesmo se o padrão da tela ou a escolha
    // do usuário o esconderia. É o caso do link compartilhado com filtro na
    // URL: sem isso a tabela mostraria uma lista filtrada e ninguém veria por
    // quê. Esconder na mão limpa o valor (ver alternarFiltro), então o filtro
    // volta a obedecer o padrão no clique seguinte.
    const filtro = (filtros ?? []).find((f) => f.id === id);
    if (filtro?.temValor === true) return true;
    return filtrosVisiveis[id] ?? filtrosOcultosPadrao[id] ?? true;
  }

  // Hidrata a personalização depois da montagem. Vem do BANCO, por usuário, para
  // seguir a pessoa em qualquer máquina (o localStorage morria ao trocar de
  // navegador, e máquina compartilhada de escritório é comum na EMT).
  React.useEffect(() => {
    if (!idTabela || !personalizavel) return;
    const entrada = obterEntrada(chaveEstado, estadoInicial);
    let ativo = true;
    // Uma leitura por tabela, não uma por instância: a tela de categorias tem
    // quatro DataTables no mesmo `idTabela` e fazia quatro buscas iguais. A
    // promessa é compartilhada e só a primeira resposta hidrata; instância que
    // monta depois já nasce lendo o estado vivo.
    entrada.leitura ??= buscarPreferenciaTabela(idTabela);
    void entrada.leitura.then((bruto) => {
      if (!ativo || entrada.hidratada) return;
      entrada.hidratada = true;
      const salvo = lerPreferenciasTabela(bruto, idsColunas, idsFiltros);
      if (!salvo) return;
      definirEstado(entrada, {
        visibilidade: { ...visibilidadePadrao, ...salvo.visiveis },
        ordem:
          salvo.ordem.length > 0 ? ordemEfetiva(salvo.ordem, idsColunas) : [],
        larguras: salvo.larguras,
        filtros: salvo.filtros,
        alturaLinha: salvo.alturaLinha,
        alturaCabecalho: salvo.alturaCabecalho,
        pesoCabecalho: salvo.pesoCabecalho,
        ordemFiltros: salvo.ordemFiltros,
        largurasFiltros: salvo.largurasFiltros,
        alturaTabela: salvo.alturaTabela,
        larguraTabela: salvo.larguraTabela,
      });
    });
    return () => {
      ativo = false;
    };
    // idsColunas/idsFiltros/visibilidadePadrao são estáveis por tela; lê uma vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveEstado, idTabela, personalizavel]);

  const foraDoPadrao =
    Object.keys(larguras).length > 0 ||
    ordemColunas.length > 0 ||
    alturaLinha !== null ||
    alturaCabecalho !== null ||
    pesoCabecalho !== null ||
    alturaTabela !== null ||
    larguraTabela !== null ||
    idsColunas.some(
      (id) => (visibilidade[id] ?? true) !== (visibilidadePadrao[id] ?? true),
    );

  /**
   * Agenda a gravação do estado que está na entrada. O pendente e o temporizador
   * vivem na entrada COMPARTILHADA: N instâncias mudando junto viram uma
   * gravação, não N iguais.
   */
  const agendarGravacao = React.useCallback(
    (entrada: EntradaTabela) => {
      if (!idTabela || !personalizavel) return;
      // Só o último estado interessa: quem arrasta gera dezenas de mudanças e o
      // banco só precisa saber onde a mão parou.
      entrada.pendente = escreverPreferenciasTabela({
        versao: VERSAO_PREFERENCIAS,
        visiveis: entrada.estado.visibilidade as Record<string, boolean>,
        ordem: entrada.estado.ordem,
        larguras: entrada.estado.larguras,
        filtros: entrada.estado.filtros,
        alturaLinha: entrada.estado.alturaLinha,
        alturaCabecalho: entrada.estado.alturaCabecalho,
        pesoCabecalho: entrada.estado.pesoCabecalho,
        ordemFiltros: entrada.estado.ordemFiltros,
        largurasFiltros: entrada.estado.largurasFiltros,
        alturaTabela: entrada.estado.alturaTabela,
        larguraTabela: entrada.estado.larguraTabela,
      });
      if (entrada.temporizador !== null) clearTimeout(entrada.temporizador);
      entrada.temporizador = setTimeout(
        () => enviarPendente(entrada, idTabela),
        ESPERA_GRAVACAO_MS,
      );
    },
    [idTabela, personalizavel],
  );

  /** Muda a preferência e agenda a gravação: é sempre esse par. */
  const aplicarPreferencia = React.useCallback(
    (parcial: Partial<EstadoTabela>) => {
      agendarGravacao(mudarEstado(parcial));
    },
    [agendarGravacao, mudarEstado],
  );

  // ---- tamanho da tabela no "Personalizar tela" ---------------------------
  // A tabela entra no mesmo modo de edição dos cards: borda direita muda a
  // largura (em % do espaço) e a de baixo a altura (px, com rolagem própria e
  // cabeçalho fixo). Contínuo, sem degrau, como os cards.
  const grades = useGrades();
  const tamanhoLigado = Boolean(idTabela) && personalizavel;
  const editandoTamanho = tamanhoLigado && (grades?.editando ?? false);
  const registrarGrade = tamanhoLigado ? grades?.registrar : undefined;
  React.useEffect(() => registrarGrade?.(), [registrarGrade]);
  const refBlocoTabela = React.useRef<HTMLDivElement>(null);
  const refAreaTabela = React.useRef<HTMLDivElement>(null);
  const [previaTabela, setPreviaTabela] = React.useState<{
    altura: number | null;
    largura: number | null;
  } | null>(null);
  const alturaTabelaEfetiva =
    editandoTamanho && previaTabela ? previaTabela.altura : alturaTabela;
  const larguraTabelaEfetiva =
    editandoTamanho && previaTabela ? previaTabela.largura : larguraTabela;

  function iniciarTamanhoTabela(
    evento: React.PointerEvent<HTMLElement>,
    borda: "direita" | "baixo" | "canto",
  ) {
    const bloco = refBlocoTabela.current;
    const area = refAreaTabela.current;
    const pai = bloco?.parentElement;
    if (!bloco || !area || !pai) return;
    evento.preventDefault();
    evento.stopPropagation();
    const alca = evento.currentTarget;
    alca.setPointerCapture(evento.pointerId);
    const inicioX = evento.clientX;
    const inicioY = evento.clientY;
    const larguraInicial = bloco.getBoundingClientRect().width;
    const alturaInicial = area.getBoundingClientRect().height;
    const larguraPai = pai.getBoundingClientRect().width || 1;
    let ultimo = { altura: alturaTabela, largura: larguraTabela };
    let quadro: number | null = null;

    function aoMover(e: PointerEvent) {
      const proximo = { ...ultimo };
      if (borda !== "baixo") {
        const pct = ((larguraInicial + e.clientX - inicioX) / larguraPai) * 100;
        proximo.largura =
          Math.round(
            Math.min(100, Math.max(LARGURA_TABELA_MINIMA, pct)) * 100,
          ) / 100;
      }
      if (borda !== "direita") {
        proximo.altura = Math.round(
          Math.min(
            ALTURA_TABELA_MAXIMA,
            Math.max(ALTURA_TABELA_MINIMA, alturaInicial + e.clientY - inicioY),
          ),
        );
      }
      ultimo = proximo;
      if (quadro !== null) return;
      quadro = requestAnimationFrame(() => {
        quadro = null;
        setPreviaTabela(ultimo);
      });
    }
    function aoSoltar() {
      if (quadro !== null) cancelAnimationFrame(quadro);
      alca.removeEventListener("pointermove", aoMover);
      alca.removeEventListener("pointerup", aoSoltar);
      alca.removeEventListener("pointercancel", aoSoltar);
      alca.removeEventListener("lostpointercapture", aoSoltar);
      setPreviaTabela(null);
      // Largura de 100% é a padrão: não guarda número que não muda nada.
      const largura =
        ultimo.largura !== null && ultimo.largura >= 100
          ? null
          : ultimo.largura;
      if (ultimo.altura !== alturaTabela || largura !== larguraTabela) {
        aplicarPreferencia({
          alturaTabela: ultimo.altura,
          larguraTabela: largura,
        });
      }
    }
    alca.addEventListener("pointermove", aoMover);
    alca.addEventListener("pointerup", aoSoltar);
    alca.addEventListener("pointercancel", aoSoltar);
    alca.addEventListener("lostpointercapture", aoSoltar);
  }

  /** Com altura escolhida a tabela rola por dentro, então o cabeçalho fica fixo. */
  const cabecalhoFixoEfetivo = cabecalhoFixo || alturaTabelaEfetiva !== null;

  // Conta as instâncias montadas. A ÚLTIMA a sair grava o que estava esperando o
  // debounce (sair da tela não pode perder o último ajuste) e descarta a entrada,
  // para a tela remontada nascer do banco e não do estado da visita anterior.
  React.useEffect(() => {
    const entrada = obterEntrada(chaveEstado, estadoInicial);
    entrada.montadas += 1;
    return () => {
      entrada.montadas -= 1;
      if (entrada.montadas > 0) return;
      enviarPendente(entrada, idTabela);
      ESTADOS_TABELA.delete(chaveEstado);
    };
    // `estadoInicial` é congelado na montagem (ver a declaração dele), então
    // entra na lista sem risco de zerar a contagem a cada render do pai.
  }, [chaveEstado, estadoInicial, idTabela]);

  // Fechar a aba e recarregar NÃO rodam cleanup de efeito, e é justo aí que se
  // perde o ajuste preso no debounce. `pagehide` e `visibilitychange` são o par
  // que funciona no Safari do iPhone, onde `beforeunload` não é confiável.
  React.useEffect(() => {
    if (!idTabela || !personalizavel) return;
    function gravarAgora() {
      const entrada = ESTADOS_TABELA.get(chaveEstado);
      // Nada pendente é o caso normal, e enviarPendente não faz nada: com N
      // instâncias na tela, a primeira a rodar limpa o pendente e as outras
      // passam batido, então continua sendo uma gravação só.
      if (entrada) enviarPendente(entrada, idTabela);
    }
    function aoEsconder() {
      if (document.visibilityState === "hidden") gravarAgora();
    }
    window.addEventListener("pagehide", gravarAgora);
    document.addEventListener("visibilitychange", aoEsconder);
    return () => {
      window.removeEventListener("pagehide", gravarAgora);
      document.removeEventListener("visibilitychange", aoEsconder);
    };
  }, [chaveEstado, idTabela, personalizavel]);

  const paginacao: PaginationState = onPaginationChange
    ? { pageIndex: pageIndex ?? 0, pageSize: pageSize ?? TAMANHO_PADRAO }
    : paginacaoInterna;
  const ordenacao: SortingState = onSortingChange
    ? (sorting ?? [])
    : ordenacaoInterna;

  const aoMudarPaginacao: OnChangeFn<PaginationState> = (atualizador) => {
    const nova =
      typeof atualizador === "function" ? atualizador(paginacao) : atualizador;
    if (onPaginationChange) onPaginationChange(nova);
    else setPaginacaoInterna(nova);
  };

  const aoMudarOrdenacao: OnChangeFn<SortingState> = (atualizador) => {
    const nova =
      typeof atualizador === "function" ? atualizador(ordenacao) : atualizador;
    if (onSortingChange) onSortingChange(nova);
    else setOrdenacaoInterna(nova);
  };

  const aoMudarVisibilidade: OnChangeFn<VisibilityState> = (atualizador) => {
    const nova =
      typeof atualizador === "function"
        ? atualizador(visibilidade)
        : atualizador;
    aplicarPreferencia({ visibilidade: nova });
  };

  const aoMudarLarguras: OnChangeFn<ColumnSizingState> = (atualizador) => {
    const nova =
      typeof atualizador === "function" ? atualizador(larguras) : atualizador;
    aplicarPreferencia({ larguras: nova });
  };

  /** Aplica a altura em TODAS as linhas. `null` volta para a automática. */
  const aplicarAltura = React.useCallback(
    (proxima: number | null) => {
      aplicarPreferencia({
        alturaLinha: proxima === null ? null : limitarAltura(proxima),
      });
    },
    [aplicarPreferencia],
  );

  /** Altura da faixa do cabeçalho. `null` volta para a automática. */
  const aplicarAlturaCabecalho = React.useCallback(
    (proxima: number | null) => {
      aplicarPreferencia({
        alturaCabecalho:
          proxima === null ? null : limitarAlturaCabecalho(proxima),
      });
    },
    [aplicarPreferencia],
  );

  /** Peso do rótulo do cabeçalho. `null` volta para o padrão do design. */
  const aplicarPesoCabecalho = React.useCallback(
    (proximo: number | null) => {
      aplicarPreferencia({ pesoCabecalho: proximo });
    },
    [aplicarPreferencia],
  );

  function restaurarPadrao() {
    const entrada = mudarEstado({
      visibilidade: visibilidadePadrao,
      ordem: [],
      larguras: {},
      filtros: {},
      alturaLinha: null,
      alturaCabecalho: null,
      pesoCabecalho: null,
      ordemFiltros: [],
      largurasFiltros: {},
      alturaTabela: null,
      larguraTabela: null,
    });
    // Uma gravação em espera aqui ressuscitaria o que a pessoa acabou de limpar.
    descartarPendente(entrada);
    // O delete entra na fila ATRÁS do save que talvez já tenha partido (o flush
    // do debounce pode ter saído poucos ms antes do clique). Sem a fila as duas
    // chamadas correm sem ordem, o delete pode chegar primeiro e a preferência
    // volta viva no próximo carregamento.
    if (idTabela && personalizavel) {
      enfileirar(entrada, () => limparPreferenciaTabela(idTabela));
    }
  }

  /**
   * Liga ou desliga um filtro. Desligar filtro com valor LIMPA o valor: filtro
   * ativo e invisível é a pior combinação possível, porque a tabela mostra uma
   * lista filtrada e ninguém vê por quê.
   */
  /** Algum filtro desta tabela está preenchido agora? */
  const temFiltroAtivo = (filtros ?? []).some(
    (filtro) => filtro.temValor === true,
  );
  /** O que vai para a gaveta do celular: tudo menos o `fixo` (a busca). */
  const filtrosGaveta = (filtros ?? []).filter(
    (filtro) => filtro.fixo !== true,
  );
  /** Quantos, para o selo do botão "Filtros" do celular. */
  const qtdFiltrosAtivos = filtrosGaveta.filter(
    (filtro) => filtro.temValor === true,
  ).length;

  /**
   * Limpa todos os filtros preenchidos de uma vez.
   *
   * Dois caminhos, e a diferença NÃO é gosto:
   *
   * - **`onLimparFiltros` da tela, quando existe.** Obrigatório em tela cujos
   *   filtros vivem na URL: lá cada `onLimpar` é uma escrita que parte do
   *   `searchParams` da renderização, e chamar um por filtro faz a segunda desfazer
   *   a primeira (ver a LIMITAÇÃO em `use-filtros-url.test.tsx`). A tela limpa tudo
   *   numa escrita só. Foi medido: sem isso, limpar busca e status limpava a busca
   *   e o status voltava.
   * - **Laço por filtro, como reserva.** Serve para tela cujo filtro é estado
   *   local ou de sessão: ali cada `setState` é independente e o React agrupa os
   *   dois no mesmo render, então o laço está correto.
   *
   * O laço percorre a lista INTEIRA, inclusive filtro escondido no menu: filtro
   * oculto com valor continua filtrando a lista, e pular ele deixaria a tela
   * filtrada por algo que não aparece em lugar nenhum, logo depois de a pessoa
   * clicar em "limpar". Só chama `onLimpar` de quem tem valor, porque cada chamada
   * é um re-render.
   *
   * Volta para a primeira página quando a tabela pagina no servidor: página 3 de
   * uma lista que deixou de ser filtrada quase sempre não existe, e cair em
   * página vazia parece "limpei e não veio nada". Tela com `onLimparFiltros` já
   * zera a página na própria escrita, então aqui isso não se repete.
   */
  function limparFiltros() {
    if (onLimparFiltros) {
      onLimparFiltros();
      return;
    }
    for (const filtro of filtros ?? []) {
      if (filtro.temValor === true) filtro.onLimpar?.();
    }
    if (onPaginationChange && paginacao.pageIndex !== 0) {
      onPaginationChange({ pageIndex: 0, pageSize: paginacao.pageSize });
    }
  }

  function alternarFiltro(id: string) {
    const filtro = (filtros ?? []).find((f) => f.id === id);
    if (!filtro || filtro.fixo) return;

    const visivelAgora = filtroVisivel(id);
    const proximos = { ...filtrosVisiveis, [id]: !visivelAgora };
    if (visivelAgora && filtro.temValor) filtro.onLimpar?.();
    aplicarPreferencia({ filtros: proximos });
  }

  /** Ordem e largura dos filtros na barra, no modo "Personalizar tela". */
  const personalizacaoFiltros: PersonalizacaoFiltros | undefined =
    idTabela && personalizavel
      ? {
          ordem: ordemFiltros,
          larguras: largurasFiltros,
          onOrdem: (proxima) => aplicarPreferencia({ ordemFiltros: proxima }),
          onLargura: (id, px) => {
            const proximas = { ...largurasFiltros };
            if (px === null) delete proximas[id];
            else proximas[id] = px;
            aplicarPreferencia({ largurasFiltros: proximas });
          },
          onOcultar: alternarFiltro,
          // Só o que é dos filtros: colunas e alturas têm o "Restaurar" delas. Não
          // limpa valor: filtro preenchido aparece sempre, mesmo oculto por padrão.
          onRestaurar: () =>
            aplicarPreferencia({
              filtros: {},
              ordemFiltros: [],
              largurasFiltros: {},
            }),
          foraDoPadrao:
            ordemFiltros.length > 0 ||
            Object.keys(largurasFiltros).length > 0 ||
            Object.keys(filtrosVisiveis).length > 0,
        }
      : undefined;

  function reordenar(idOrigem: string, idDestino: string) {
    if (idOrigem === idDestino) return;
    const atual =
      ordemColunas.length > 0
        ? ordemEfetiva(ordemColunas, idsColunas)
        : idsColunas;
    const proxima = atual.filter((id) => id !== idOrigem);
    const posicao = proxima.indexOf(idDestino);
    proxima.splice(posicao < 0 ? proxima.length : posicao, 0, idOrigem);
    aplicarPreferencia({ ordem: proxima });
  }

  /**
   * Começa o arraste da borda de baixo de uma linha. A altura de partida é a
   * altura que a linha tem AGORA na tela (medida), então arrastar a partir da
   * automática continua de onde o olho está.
   */
  function iniciarArrasteAltura(
    evento: React.MouseEvent<HTMLElement>,
    idLinha: string,
    alvo: "linha" | "cabecalho" = "linha",
  ) {
    evento.preventDefault();
    evento.stopPropagation();
    const faixa = evento.currentTarget.closest("tr");
    const medida = faixa?.getBoundingClientRect().height ?? ALTURA_LINHA_PADRAO;
    setArrasteAltura({
      alvo,
      idLinha,
      clienteY: evento.clientY,
      // Cada alvo tem limites próprios: o cabeçalho desce mais que a linha
      // porque nele não mora botão, e sobe menos porque não precisa.
      alturaBase:
        alvo === "cabecalho"
          ? limitarAlturaCabecalho(alturaCabecalho ?? medida)
          : limitarAltura(alturaLinha ?? medida),
    });
  }

  // O mouse sai da linha no meio do arraste, então quem escuta é a janela. O
  // arraste em si não muda de identidade a cada pixel (o que muda é a altura),
  // então os ouvintes são registrados uma vez por gesto.
  React.useEffect(() => {
    if (arrasteAltura === null) return;
    const { clienteY, alturaBase, alvo } = arrasteAltura;
    const aplicar =
      alvo === "cabecalho" ? aplicarAlturaCabecalho : aplicarAltura;

    function mover(evento: MouseEvent) {
      aplicar(alturaBase + (evento.clientY - clienteY));
    }
    function soltar() {
      setArrasteAltura(null);
    }

    window.addEventListener("mousemove", mover);
    window.addEventListener("mouseup", soltar);
    return () => {
      window.removeEventListener("mousemove", mover);
      window.removeEventListener("mouseup", soltar);
    };
  }, [arrasteAltura, aplicarAltura, aplicarAlturaCabecalho]);

  /**
   * Grava largura de coluna. Lê o mapa da entrada COMPARTILHADA (e não o
   * `larguras` desta renderização) porque quem chama vem de gesto: o valor tem
   * que se somar ao que a instância irmã acabou de mudar, não substituir.
   */
  const definirLarguras = React.useCallback(
    (novas: Record<string, number>) => {
      const entrada = obterEntrada(chaveEstado, estadoInicial);
      definirEstado(entrada, {
        larguras: { ...entrada.estado.larguras, ...novas },
      });
      agendarGravacao(entrada);
    },
    [agendarGravacao, chaveEstado, estadoInicial],
  );

  /** As células (cabeçalho e corpo) de uma coluna nesta instância da tabela. */
  function celulasDaColuna(idColuna: string): HTMLElement[] {
    const raiz = refTabela.current;
    if (raiz === null) return [];
    return Array.from(
      raiz.querySelectorAll<HTMLElement>("[data-coluna]"),
    ).filter((celula) => celula.dataset.coluna === idColuna);
  }

  /**
   * O que medir dentro de uma célula: o `[data-medir]` quando existe, senão o
   * primeiro elemento de conteúdo. As ALÇAS são puladas de propósito: elas moram
   * dentro da célula (a de largura no cabeçalho, a de altura na primeira célula da
   * linha) e seriam o "primeiro elemento" de uma célula cujo conteúdo é só texto.
   * Medir a alça daria 12px em toda coluna e o ajuste ao conteúdo viraria "encolhe
   * tudo para o mínimo".
   */
  function conteudoMedivel(celula: HTMLElement): HTMLElement | null {
    const marcado = celula.querySelector<HTMLElement>("[data-medir]");
    if (marcado !== null) return marcado;
    for (const filho of celula.children) {
      if (filho instanceof HTMLElement && filho.dataset.alca === undefined) {
        return filho;
      }
    }
    return null;
  }

  /**
   * Largura que cada coluna precisa para caber o conteúdo que está NA TELA (o
   * maior entre o cabeçalho e as células da página), presa entre o mínimo e o
   * máximo. É o duplo clique na divisória e o "Ajustar ao conteúdo" do menu.
   *
   * Medir exige soltar a largura do elemento antes: célula truncada tem retângulo
   * do tamanho da CÉLULA, então sem `max-content` a medida nunca encolheria uma
   * coluna larga demais, que é justo o caso que dói ("Descrição e categoria" com
   * 2.349 linhas). As fases são de propósito: primeiro joga fora o que o CSS
   * escondeu (só leitura), depois escreve em todos, DEPOIS lê todos, DEPOIS devolve
   * o estilo — assim o navegador faz um recálculo de layout por gesto, e não um por
   * célula.
   *
   * Coluna com `naoTruncar` (data, número, badge) não tem o `[data-medir]`; nela a
   * medida cai no primeiro elemento da célula. Isso mede certo TAMBÉM na célula
   * montada de várias linhas, e o caso que importa é a "Descrição e categoria"
   * (`CelulaDescricaoCategoria`: um `div.min-w-0` com a descrição e a categoria
   * dentro). O `max-content` do div de fora é o MAIOR max-content dos filhos, e
   * nenhum dos dois declara `white-space`, então o `nowrap` daqui é herdado pelos
   * dois e a medida sai como a mais larga das duas linhas em uma linha só — ela
   * ENCOLHE a coluna quando o texto é curto, não devolve a largura atual. Vale
   * também com a descrição quebrando em várias linhas: `max-content` ignora as
   * quebras de linha opcionais por definição. O que não mede certo é descendente
   * com largura em porcentagem (`w-full` e afins), que se resolve contra o pai
   * `max-content` e trava a medida na largura de agora; nenhuma célula do app
   * está nesse caso hoje.
   */
  function medirLarguras(ids: string[]): Record<string, number> {
    const raiz = refTabela.current;
    if (raiz === null) return {};
    // Tabela inteira fora da tela: não há o que medir, e medir zero gravaria o
    // mínimo em TODAS as colunas de uma vez.
    if (ocultoPeloCss(raiz, null)) return {};

    // Fase 0, só leitura de estilo: agrupa as células por coluna e descarta a
    // coluna que o CSS escondeu (`esconderAte` abaixo do breakpoint, hoje em
    // Ordens de compra e Cotações). Coluna não renderizada mede zero e sairia com
    // 60px gravado NA PREFERÊNCIA: quem clica no ajuste com a janela estreita
    // acharia a coluna esmagada ao abrir a mesma tela num monitor grande, e a
    // única saída seria o "Restaurar padrão", que joga fora ordem e visibilidade
    // também. Coluna que não está na tela de verdade fica INTACTA: nem medida,
    // nem gravada.
    //
    // Esta leitura vem toda ANTES das escritas de estilo pelo mesmo motivo das
    // três fases seguintes: `getComputedStyle` intercalado com escrita custaria um
    // recálculo de estilo por célula.
    const porColuna = new Map<string, HTMLElement[]>();
    for (const celula of raiz.querySelectorAll<HTMLElement>("[data-coluna]")) {
      const id = celula.dataset.coluna;
      if (id === undefined || !ids.includes(id)) continue;
      const lista = porColuna.get(id);
      if (lista === undefined) porColuna.set(id, [celula]);
      else lista.push(celula);
    }
    const celulasNaTela: { id: string; celula: HTMLElement }[] = [];
    for (const [id, celulasDaColuna] of porColuna) {
      if (ocultoPeloCss(celulasDaColuna[0], raiz)) continue;
      for (const celula of celulasDaColuna) celulasNaTela.push({ id, celula });
    }

    const alvos: {
      id: string;
      no: HTMLElement;
      ehCabecalho: boolean;
      largura: string;
      espacoBranco: string;
      larguraMaxima: string;
      encolher: string;
    }[] = [];

    for (const { id, celula } of celulasNaTela) {
      const alvo = conteudoMedivel(celula);
      if (alvo === null) continue;
      alvos.push({
        id,
        no: alvo,
        ehCabecalho: celula.tagName === "TH",
        largura: alvo.style.width,
        espacoBranco: alvo.style.whiteSpace,
        larguraMaxima: alvo.style.maxWidth,
        encolher: alvo.style.flexShrink,
      });
      alvo.style.width = "max-content";
      alvo.style.whiteSpace = "nowrap";
      alvo.style.maxWidth = "none";
      // O texto do cabeçalho é item flex ao lado do ícone de ordenação, e item
      // flex ENCOLHE mesmo com `max-content`: sem travar o encolhimento, a medida
      // do cabeçalho nunca passaria da largura atual da coluna.
      alvo.style.flexShrink = "0";
    }

    const maiores = new Map<string, number>();
    for (const alvo of alvos) {
      const coluna = table.getColumn(alvo.id);
      const folgaIcone =
        alvo.ehCabecalho && coluna?.getCanSort() === true
          ? FOLGA_ICONE_ORDENACAO
          : 0;
      const medida = alvo.no.getBoundingClientRect().width + folgaIcone;
      maiores.set(alvo.id, Math.max(maiores.get(alvo.id) ?? 0, medida));
    }

    for (const alvo of alvos) {
      alvo.no.style.width = alvo.largura;
      alvo.no.style.whiteSpace = alvo.espacoBranco;
      alvo.no.style.maxWidth = alvo.larguraMaxima;
      alvo.no.style.flexShrink = alvo.encolher;
    }

    const larguras: Record<string, number> = {};
    for (const [id, medida] of maiores) {
      const coluna = table.getColumn(id);
      if (!coluna) continue;
      larguras[id] = limitarLargura(coluna, Math.ceil(medida) + FOLGA_CELULA);
    }
    return larguras;
  }

  /** Ajusta ao conteúdo as colunas pedidas. Nada medido, nada mudado. */
  function ajustarAoConteudo(ids: string[]) {
    const medidas = medirLarguras(ids);
    if (Object.keys(medidas).length > 0) definirLarguras(medidas);
  }

  /** "Ajustar ao conteúdo" do menu Colunas: todas as visíveis que dão para mexer. */
  function ajustarTodasAoConteudo() {
    ajustarAoConteudo(
      table
        .getVisibleLeafColumns()
        .filter((coluna) => coluna.getCanResize())
        .map((coluna) => coluna.id),
    );
  }

  /**
   * O gesto de largura, do mousedown ao mouseup. `clienteX` vem do mouse ou do
   * dedo.
   *
   * Os ouvintes de janela nascem AQUI, na mesma tarefa do mousedown, e não num
   * efeito que reage a estado. O mouse sai do cabeçalho no meio do arraste, então
   * quem escuta tem que ser a janela, mas registrar isso num efeito abria uma
   * janela cega entre o clique e o React rodar o efeito (que é depois da pintura):
   * movimento que caía ali era perdido, e o gesto que cabia todo ali simplesmente
   * não acontecia. Não é hipótese de teste: um arraste real disparado pela
   * automação do Chrome (eventos de entrada do sistema, os mesmos de uma pessoa)
   * não redimensionava nada. Na mão vira "às vezes o arraste não pega".
   *
   * A alça de ALTURA nunca sofreu disso mesmo escutando por efeito porque a conta
   * dela é ABSOLUTA (`alturaBase + (clientY - clienteY)`): perder os primeiros
   * movimentos não muda o resultado, basta UM movimento chegar depois. O gesto de
   * largura soma PASSOS (é o que faz o limite não acumular excedente) e desenha já
   * no clique, então movimento perdido é largura perdida.
   *
   * O outro ponto principal: o gesto NÃO passa pelo estado do React enquanto a mão
   * anda. Escreve a largura direto na `th` (com `table-fixed` é ela que manda na
   * coluna), move a linha guia e troca o texto da etiqueta de px. O estado só
   * marca QUE existe um gesto, para a guia montar e a alça acender.
   *
   * A guia e a etiqueta saem de uma MEDIDA da `th` a cada movimento (ver
   * medirNaTela), não de uma conta sobre a largura declarada: é um recálculo de
   * layout por movimento do mouse, e nenhuma renderização de célula. A mesma
   * medida serve para a borda ACOMPANHAR O CURSOR 1 para 1 (ver o ganho, em
   * desenhar e em mover), que é o que faz o gesto parecer planilha.
   *
   * Medido nesta suíte com 25 linhas e 15 colunas: com `columnResizeMode:
   * "onChange"` um arraste de 20 passos custava 7.875 renderizações de célula
   * (375 por pixel andado). Aqui custa ZERO durante o gesto e uma renderização no
   * fim, quando o valor final vira preferência.
   */
  function iniciarArrasteLargura(
    coluna: Column<TData, unknown>,
    clienteX: number,
  ) {
    const idColuna = coluna.id;
    const gestoVivo = refGesto.current;
    if (gestoVivo !== null) {
      // Chegar um mousedown com gesto de pé acontece em dois casos: tela híbrida,
      // que manda touchstart E mousedown no mesmo toque, e mouseup perdido (mão
      // solta fora da janela, sobre o devtools ou um menu nativo), que sem saída
      // deixaria a alça morta até a tela desmontar.
      //
      // Na MESMA coluna o certo é CONTINUAR o gesto, só mudando a âncora para o
      // clique de agora. Recomeçar leria a largura de partida do TanStack, que
      // ainda é a de antes do arraste (o valor só é gravado no soltar), e a coluna
      // daria um pulo para trás. Em coluna diferente, o gesto antigo é fechado (ele
      // grava a largura que está na tela, então nada se perde) e o novo começa
      // limpo, porque a largura declarada da OUTRA coluna está em dia.
      if (gestoVivo.idColuna === idColuna) {
        gestoVivo.reancorar(clienteX);
        return;
      }
      gestoVivo.soltar();
    }

    const larguraBase = Math.round(coluna.getSize());
    const minima = coluna.columnDef.minSize ?? LARGURA_MINIMA;
    const maxima = coluna.columnDef.maxSize ?? LARGURA_MAXIMA;
    const cabecalhos = celulasDaColuna(idColuna).filter(
      (celula) => celula.tagName === "TH",
    );
    const tabela = refTabela.current;
    // A `th` desta coluna nesta instância: é dela que sai toda a medida do gesto.
    const cabecalhoDaColuna: HTMLElement | null = cabecalhos[0] ?? null;
    // Onde a divisória está agora, em px a partir da borda esquerda da tabela: é
    // daqui que a linha guia sai quando NÃO dá para medir (ver medirNaTela).
    const bordaInicial =
      cabecalhoDaColuna !== null && tabela !== null
        ? cabecalhoDaColuna.getBoundingClientRect().right -
          tabela.getBoundingClientRect().left
        : 0;
    /** A largura DECLARADA que está escrita na `th` agora, e que o soltar grava. */
    let larguraAtual = larguraBase;
    /**
     * A mesma largura declarada, COM FRAÇÃO. O gesto acumula aqui e só arredonda
     * para escrever no DOM: com a escala compensada 1px de mouse pode valer 0,7px
     * de largura declarada, e arredondar a cada movimento comeria o resto de cada
     * passo, deixando a borda para trás do cursor num arraste lento.
     */
    let larguraExata = larguraBase;
    /**
     * De onde o PRÓXIMO movimento conta. Anda a cada movimento em vez de ficar
     * fixa no mousedown porque o gesto soma PASSOS: assim o que passou do limite
     * de largura não fica guardado em lugar nenhum, e inverter a mão no fim do
     * curso volta a andar na hora. Guardar o deslocamento bruto desde o clique é o
     * erro clássico aqui: a coluna fica parada no limite acumulando 300px de mouse
     * e dispara quando a mão volta.
     */
    let ancoraX = clienteX;
    /**
     * Quantos pixels a BORDA anda na tela por pixel somado na largura DECLARADA.
     * O gesto converte o passo do mouse em largura dividindo por ele, e é isso que
     * faz a borda acompanhar o dedo em tabela que escala.
     *
     * Por que não basta o fator `larguraNaTela / larguraDeclarada`: numa tabela
     * `w-full table-fixed` com a soma das declaradas MENOR que o contêiner, o
     * navegador reparte a sobra proporcionalmente, ou seja cada coluna rende
     * `declarada x contêiner / soma`. Engordar ESTA coluna aumenta a soma, então o
     * fator de todas cai no mesmo movimento, e a borda também depende das colunas à
     * ESQUERDA, que encolhem junto. O efeito líquido é a borda andar MENOS que a
     * largura declarada (medido em Cadastros > Formas de pagamento e Financeiro >
     * Contas bancárias: 100px de mouse moviam a borda 86), enquanto o fator
     * `naTela/declarada` (1,31 naquelas telas) diria para andar MENOS ainda e
     * pioraria o atraso. Por isso o ganho é MEDIDO, não deduzido: a borda medida
     * antes e depois de cada escrita entrega a conta real do navegador, sem a
     * gente depender de como ele reparte a sobra.
     *
     * 1 é o valor honesto sem medida (jsdom, tabela oculta) e é exatamente o que a
     * tabela que já rola na horizontal faz de verdade: ali declarada e tela
     * coincidem e o gesto sempre foi 1 para 1.
     */
    let ganho = 1;
    /** Último par (declarada, borda) medido: é dele que sai o ganho do próximo passo. */
    let amostra: { declarada: number; borda: number } | null = null;

    /**
     * Onde a divisória está e que largura a coluna tem AGORA NA TELA, medidos da
     * `th`, mais a linha de baixo do cabeçalho visível. `null` = não há layout
     * para ler (jsdom no teste, tabela oculta): rect zerado é "não deu para
     * medir", não coluna de 0px.
     *
     * Medir é obrigatório porque a tabela é `w-full table-fixed`: quando a soma
     * das larguras DECLARADAS é menor que o contêiner, o navegador escala todas as
     * colunas proporcionalmente para preencher, e aí somar 100px na largura
     * declarada não move a borda 100px na tela. Medido em Cadastros > Formas de
     * pagamento e Financeiro > Contas bancárias (~1.110px declarados num contêiner
     * de ~1.450px): a borda anda 85 a 96px enquanto a conta declarada andava 100, e
     * numa coluna gorda a guia descolava ~14px da divisória. Nas telas que já rolam
     * na horizontal (Lançamentos, fila de aprovação) as duas contas coincidem, e é
     * por isso que o erro passou.
     */
    function medirNaTela(): {
      borda: number;
      largura: number;
      baseDoCabecalho: number;
    } | null {
      if (cabecalhoDaColuna === null || tabela === null) return null;
      const retCabecalho = cabecalhoDaColuna.getBoundingClientRect();
      if (retCabecalho.width === 0) return null;
      const retTabela = tabela.getBoundingClientRect();
      return {
        borda: retCabecalho.right - retTabela.left,
        largura: Math.round(retCabecalho.width),
        // Com `cabecalhoFixo` a `th` é sticky, então o rect dela acompanha a
        // rolagem: a etiqueta sai daqui para ficar colada no cabeçalho que está À
        // VISTA. Antes ela morava no topo do CONTEÚDO e, com meia tela rolada,
        // ficava fora de vista em Ordens, Cotações, Aprovação de pagamentos e
        // Pagamentos diretos, justo as quatro de cabeçalho fixo.
        baseDoCabecalho: retCabecalho.bottom - retTabela.top,
      };
    }

    function desenhar(declarada: number) {
      larguraExata = declarada;
      // A `th` só recebe px inteiro: é o número que a preferência vai guardar e
      // que o TanStack devolve em `getSize()`, então a tela não pode mostrar uma
      // largura que a próxima visita não reproduz.
      const largura = Math.round(declarada);
      larguraAtual = largura;
      for (const celula of cabecalhos) {
        celula.style.width = `${largura}px`;
      }
      // Ler DEPOIS de escrever, no mesmo movimento do mouse: é UM recálculo de
      // layout por movimento, e é o preço de a guia e a etiqueta dizerem a verdade
      // do que está na tela. Continua sem re-renderizar célula nenhuma.
      const naTela = medirNaTela();
      if (naTela !== null) {
        // O ganho sai de duas medidas consecutivas da MESMA borda, uma antes e
        // outra depois desta escrita. Medir a cada movimento (em vez de fixar no
        // mousedown) é obrigatório: a escala muda conforme a soma das larguras
        // muda, e num arraste longo o ganho caminha (nas telas que escalam ele sobe
        // até 1 quando a soma alcança o contêiner e a tabela passa a rolar). Fixar
        // no clique deixaria o gesto elástico justo no fim do curso.
        if (amostra !== null) {
          const passoDeclarado = largura - amostra.declarada;
          // Passo declarado menor que 1px não mede nada (é o arredondamento do
          // DOM), e dividir por ele é justamente a divisão por zero: mantém o ganho
          // que já estava valendo.
          if (Math.abs(passoDeclarado) >= 1) {
            const medido = (naTela.borda - amostra.borda) / passoDeclarado;
            // Borda que não andou (ou andou para o lado errado) não é escala: é
            // borda presa, o caso da última coluna de uma tabela que escala, cuja
            // borda direita é a do contêiner e nenhuma largura declarada move. Ali
            // o ganho 1 é a única saída sã, senão dividir por quase zero jogava a
            // coluna no máximo num piscar. Ganho medido de verdade entra preso na
            // faixa (ver GANHO_MINIMO): fora dela o gesto ficaria elástico.
            ganho =
              Number.isFinite(medido) && medido > 0
                ? Math.min(GANHO_MAXIMO, Math.max(GANHO_MINIMO, medido))
                : 1;
          }
        }
        amostra = { declarada: largura, borda: naTela.borda };
      }
      // A guia só entra no DOM na renderização que este mousedown dispara, então
      // no clique (e num movimento que chegue antes dela) não há o que mover: quem
      // a põe no lugar assim que ela monta é o efeito que chama `redesenhar`.
      if (refGuia.current !== null) {
        refGuia.current.style.left = `${
          naTela === null
            ? bordaInicial + (largura - larguraBase)
            : naTela.borda
        }px`;
      }
      if (refRotuloGuia.current !== null) {
        // A etiqueta mostra a largura REAL na tela, que com o escalonamento do
        // `table-fixed` pode ser ~30% maior que a declarada. Quem lê "240 px"
        // precisa achar 240px de coluna, não o número que o TanStack guarda.
        refRotuloGuia.current.textContent = `${naTela?.largura ?? largura} px`;
        refRotuloGuia.current.style.top = `${(naTela?.baseDoCabecalho ?? 0) + 4}px`;
      }
    }

    /**
     * Converte o passo do mouse em largura declarada e desenha. Dividir pelo ganho
     * é o que faz a borda (e a guia, que sai dela) acompanhar o cursor 1 para 1 nas
     * duas direções, tanto na tabela que escala quanto na que já rola.
     *
     * O limite é aplicado na largura DECLARADA, que é o que LARGURA_MINIMA e
     * LARGURA_MAXIMA querem dizer. Chegando lá a borda para e o cursor segue
     * sozinho; como a âncora andou, nada do excedente fica guardado e a volta
     * começa a andar no primeiro pixel.
     */
    function mover(clienteAtual: number) {
      const passoMouse = clienteAtual - ancoraX;
      ancoraX = clienteAtual;
      if (passoMouse === 0) return;
      desenhar(
        Math.min(maxima, Math.max(minima, larguraExata + passoMouse / ganho)),
      );
    }

    function aoMoverMouse(evento: MouseEvent) {
      mover(evento.clientX);
    }
    function aoMoverDedo(evento: TouchEvent) {
      const toque = evento.touches[0];
      if (toque === undefined) return;
      // Sem isto o dedo arrasta a coluna E rola a página junto.
      if (evento.cancelable) evento.preventDefault();
      mover(toque.clientX);
    }
    function encerrar() {
      window.removeEventListener("mousemove", aoMoverMouse);
      window.removeEventListener("mouseup", soltar);
      window.removeEventListener("touchmove", aoMoverDedo);
      window.removeEventListener("touchend", soltar);
      window.removeEventListener("touchcancel", soltar);
    }
    function soltar() {
      // O gesto tira os próprios ouvintes: eles não são mais de um efeito, então
      // não existe cleanup de efeito para fazer isso no fim do arraste.
      encerrar();
      refGesto.current = null;
      // Grava a largura DECLARADA (`larguraAtual`), nunca a que a guia e a etiqueta
      // mostraram: é a declarada que o TanStack consome e devolve em
      // `column.getSize()`, e é ela que a preferência tem que reproduzir na próxima
      // visita. A largura na tela é consequência do `table-fixed` escalando as
      // colunas para preencher o contêiner (ver medirNaTela) e muda com o tamanho
      // da janela, então guardar aquele número faria a coluna crescer a cada
      // recarregamento numa tela larga.
      //
      // Uma gravação por gesto, com o valor onde a mão parou. Clique na divisória
      // sem andar não é gesto nenhum: gravar ali criaria preferência de largura do
      // nada (e acenderia o "Restaurar padrão") num clique que não mudou nada.
      if (larguraAtual !== larguraBase) {
        definirLarguras({ [idColuna]: larguraAtual });
      }
      setArrasteLargura(null);
    }

    // Escutar ANTES de qualquer outra coisa é o conserto: daqui para frente não
    // existe movimento que o gesto não veja, nem que ele dependa de renderização.
    window.addEventListener("mousemove", aoMoverMouse);
    window.addEventListener("mouseup", soltar);
    window.addEventListener("touchmove", aoMoverDedo, { passive: false });
    window.addEventListener("touchend", soltar);
    window.addEventListener("touchcancel", soltar);
    refGesto.current = {
      idColuna,
      redesenhar: () => desenhar(larguraExata),
      reancorar: (clienteAtual: number) => {
        ancoraX = clienteAtual;
      },
      soltar,
      encerrar,
    };

    // Sonda de 2px: escreve, mede a borda e volta para a largura de partida, tudo
    // na mesma tarefa, sem pintar nada. É o par de medidas que dá o ganho ANTES do
    // primeiro movimento, senão o primeiro passo (que num arraste rápido já é um
    // pulo de dezenas de pixels) andaria sem compensar e o atraso ficaria até o
    // fim do gesto. Se a largura de partida já está no teto, a sonda vai para
    // baixo: escrever acima do máximo, mesmo por um instante, é largura que a
    // coluna não pode ter.
    desenhar(
      larguraBase + SONDA_GANHO <= maxima
        ? larguraBase + SONDA_GANHO
        : larguraBase - SONDA_GANHO,
    );
    desenhar(larguraBase);

    // Só o que RENDERIZA: a guia entra na tela, a alça acende e o cursor da tabela
    // vira col-resize. O gesto já está de pé sem depender desta renderização.
    setArrasteLargura({ idColuna });
  }

  /**
   * A guia e a etiqueta só existem no DOM depois da renderização que o mousedown
   * disparou, então o desenho feito no clique não as alcança: este efeito é o que
   * as põe na borda medida assim que elas montam. É desenho, não gesto: o arraste
   * funciona igual se este efeito atrasar (ver iniciarArrasteLargura).
   */
  React.useEffect(() => {
    if (arrasteLargura === null) return;
    const gesto = refGesto.current;
    if (gesto === null) return;
    const tabela = refTabela.current;
    if (refGuia.current !== null && tabela !== null) {
      // A guia desce a tabela inteira, e a altura só existe em px: dentro de um
      // contêiner que rola, `bottom-0` mediria a janela visível, não a tabela.
      refGuia.current.style.height = `${tabela.offsetHeight}px`;
    }
    gesto.redesenhar();
  }, [arrasteLargura]);

  // Nada de ouvinte órfão: os ouvintes do gesto não são mais de um efeito, então
  // quem garante a saída deles quando a tela desmonta no meio do arraste é este
  // cleanup. Sem ele, trocar de rota com o botão do mouse apertado deixaria um
  // mousemove vivo escrevendo em `th` que não está mais na tela.
  React.useEffect(() => {
    return () => {
      refGesto.current?.encerrar();
      refGesto.current = null;
    };
  }, []);

  /**
   * Teclado na alça: seta ajusta fino, Shift+seta ajusta grosso, Home e End vão
   * para o mínimo e o máximo, Enter ajusta ao conteúdo. Sem isto largura de coluna
   * não existe para quem não usa mouse, e a definição de pronto do projeto exige
   * a tela usável sem mouse.
   */
  function aoTeclarNaAlca(
    evento: React.KeyboardEvent<HTMLElement>,
    coluna: Column<TData, unknown>,
  ) {
    if (evento.key === "Enter") {
      evento.preventDefault();
      evento.stopPropagation();
      ajustarAoConteudo([coluna.id]);
      return;
    }
    const passo = evento.shiftKey
      ? PASSO_LARGURA_TECLADO_GRANDE
      : PASSO_LARGURA_TECLADO;
    const atual = Math.round(coluna.getSize());
    let proxima: number | null = null;
    if (evento.key === "ArrowRight") proxima = atual + passo;
    else if (evento.key === "ArrowLeft") proxima = atual - passo;
    else if (evento.key === "Home") proxima = LARGURA_MINIMA;
    else if (evento.key === "End") proxima = LARGURA_MAXIMA;
    if (proxima === null) return;
    evento.preventDefault();
    // A linha da tabela também escuta tecla (Enter abre o registro): ajustar
    // largura não pode navegar para outra tela.
    evento.stopPropagation();
    const limitada = limitarLargura(coluna, proxima);
    // Seta no limite não grava de novo o mesmo valor: quem segura a tecla no fim
    // do curso mandaria uma gravação por repetição do teclado.
    if (limitada === Math.round(coluna.getSize())) return;
    definirLarguras({ [coluna.id]: limitada });
  }

  /**
   * Colunas que a tabela realmente renderiza.
   *
   * A seleção entra aqui e NÃO em `colunasComAcoes`, porque aquele array é o que
   * alimenta a personalização do usuário (menu "Colunas", ordem e largura
   * salvas). Checkbox não é coluna de dado e não pode virar preferência.
   */
  const expansivel = linhaExpandida !== undefined;
  const [expandidas, setExpandidas] = React.useState<ExpandedState>(() =>
    arvoreAtiva && arvoreRecolhida !== true ? true : {},
  );
  /**
   * Texto de busca da árvore, espelhado à parte do filtro de coluna do
   * TanStack (ver o `onValorChange` do campo de busca, mais abaixo). Só serve
   * para UMA coisa: saber, ainda NESTE render, se há busca em andamento, para
   * forçar `expanded: true` no `state` de baixo. Ler o filtro de volta do
   * `table` não dava: o `table` que devolve o valor novo só existe DEPOIS
   * desta chamada de `useReactTable`, e é ela que precisa do texto agora.
   */
  const [buscaArvoreTexto, setBuscaArvoreTexto] = React.useState("");
  /**
   * Enquanto a árvore tem busca em andamento, tudo fica aberto: a linha que
   * casa mantém os ancestrais visíveis (`filterFromLeafRows`, no `table`
   * abaixo), mas só APARECE se o ancestral também estiver expandido. Ignora
   * o "Recolher tudo" e qualquer chevron fechado nesse meio tempo, de
   * propósito: procurar e não achar nada por causa de um galho fechado é o
   * defeito que esta regra existe para evitar.
   */
  const expandidoNaArvore: ExpandedState =
    arvoreAtiva && buscaArvoreTexto.trim() !== "" ? true : expandidas;
  const colunasFinais = React.useMemo<ColumnDef<TData, unknown>[]>(
    () => [
      ...(expansivel ? [colunaExpansao<TData>()] : []),
      ...(selecao ? [colunaSelecao(selecao, data)] : []),
      ...colunasComAcoes,
    ],
    [expansivel, selecao, data, colunasComAcoes],
  );

  /**
   * Ordem final das colunas.
   *
   * Prepender o id da seleção é obrigatório: com `columnOrder` ligado (tabela
   * personalizável), o TanStack coloca no FIM toda coluna que não está na lista,
   * e o checkbox apareceria na ponta direita da tabela.
   *
   * Pelo mesmo motivo a ordem salva passa de novo pelo `ordemEfetiva` contra as
   * colunas de AGORA: a tela pode ganhar coluna sem remontar (o boletim de
   * medição tem uma coluna por medição, e trocar de contrato ou abrir a medição
   * do mês acrescenta uma), e coluna fora da lista iria para o fim.
   */
  const ordemFinal = React.useMemo(
    () =>
      ordemColunas.length > 0
        ? [
            ...(expansivel ? [ID_COLUNA_EXPANSAO] : []),
            ...(selecao ? [ID_COLUNA_SELECAO] : []),
            ...ordemEfetiva(ordemColunas, idsColunas),
          ]
        : ordemColunas,
    [expansivel, selecao, ordemColunas, idsColunas],
  );

  const table = useReactTable({
    data,
    columns: colunasFinais,
    state: {
      pagination: paginacao,
      sorting: ordenacao,
      ...(expansivel ? { expanded: expandidas } : {}),
      ...(arvoreAtiva ? { expanded: expandidoNaArvore } : {}),
      ...(personalizavel
        ? {
            columnVisibility: visibilidade,
            columnOrder: ordemFinal.length > 0 ? ordemFinal : undefined,
            columnSizing: larguras,
          }
        : {}),
    },
    onPaginationChange: aoMudarPaginacao,
    onSortingChange: aoMudarOrdenacao,
    ...(idDaLinha
      ? { getRowId: (registro: TData) => idDaLinha(registro) }
      : {}),
    ...(expansivel
      ? {
          onExpandedChange: setExpandidas,
          getRowCanExpand: (linha: Row<TData>) =>
            podeExpandir ? podeExpandir(linha.original) : true,
        }
      : {}),
    ...(arvoreAtiva
      ? {
          // `subLinhas` só recebe o registro (ver DataTableProps); o TanStack
          // manda também o índice, que a árvore não usa.
          getSubRows: (registro: TData) => subLinhas?.(registro),
          getExpandedRowModel: getExpandedRowModel(),
          onExpandedChange: setExpandidas,
          filterFromLeafRows: true,
        }
      : {}),
    getCoreRowModel: getCoreRowModel(),
    enableSorting: arvoreAtiva
      ? false
      : !modoServidor || onSortingChange !== undefined,
    ...(personalizavel
      ? {
          onColumnVisibilityChange: aoMudarVisibilidade,
          onColumnSizingChange: aoMudarLarguras,
          enableColumnResizing: true,
          // Sem `columnResizeMode: "onChange"`: o arraste é nosso (ver o efeito do
          // arraste de largura) e não passa pelo estado do TanStack a cada pixel,
          // que era o que re-renderizava a tabela inteira por movimento do mouse.
          // `enableColumnResizing` fica porque é ele que responde `getCanResize()`.
          defaultColumn: { minSize: LARGURA_MINIMA, maxSize: LARGURA_MAXIMA },
        }
      : { enableColumnResizing: false }),
    ...(modoServidor
      ? {
          manualPagination: true,
          manualSorting: true,
          manualFiltering: true,
          pageCount: Math.max(1, Math.ceil((total ?? 0) / paginacao.pageSize)),
        }
      : {
          // Árvore: SEM getPaginationRowModel. `table.getRowModel()` cai de
          // volta no modelo anterior a paginação (ver RowPagination no
          // TanStack), que é a árvore inteira, e a barra de baixo (que lista
          // "Próxima página") fica escondida (ver o retorno, mais abaixo).
          ...(semPaginas
            ? {}
            : { getPaginationRowModel: getPaginationRowModel() }),
          getSortedRowModel: getSortedRowModel(),
          getFilteredRowModel: getFilteredRowModel(),
        }),
  });

  const colunaBusca =
    !modoServidor && searchKey ? table.getColumn(searchKey) : undefined;

  const totalRegistros = modoServidor
    ? (total ?? 0)
    : table.getFilteredRowModel().rows.length;
  const { pageIndex: indicePagina, pageSize: tamanhoPagina } =
    table.getState().pagination;
  const de = totalRegistros === 0 ? 0 : indicePagina * tamanhoPagina + 1;
  const ate = Math.min((indicePagina + 1) * tamanhoPagina, totalRegistros);

  const linhas = table.getRowModel().rows;
  const colunasVisiveis = table.getVisibleLeafColumns();
  const papeisCartao = papeisDoCartao(colunasVisiveis, {
    selecao: [ID_COLUNA_SELECAO, "selecao"],
    acoes: [ID_COLUNA_ACOES, "acoes"],
    ocultas: [ID_COLUNA_EXPANSAO, "expandir"],
  });
  const qtdSkeleton = Math.min(tamanhoPagina, MAX_LINHAS_SKELETON);

  const colunasDoMenu: ColunaAlternavel[] = table
    .getAllLeafColumns()
    .filter((coluna) => coluna.columnDef.meta?.fixa !== true)
    .map((coluna) => ({
      id: coluna.id,
      rotulo: rotuloColuna(
        coluna.id,
        coluna.columnDef.header,
        coluna.columnDef.meta,
      ),
      visivel: coluna.getIsVisible(),
      onAlternar: (visivel) => coluna.toggleVisibility(visivel),
    }));

  const temBarra =
    colunaBusca !== undefined ||
    exportar !== undefined ||
    toolbar !== undefined ||
    personalizavel ||
    arvoreAtiva;

  function classesResponsivas<T>(
    header: Header<T, unknown> | Cell<T, unknown>,
  ): string | undefined {
    const esconderAte = header.column.columnDef.meta?.esconderAte;
    return esconderAte ? CLASSES_ESCONDER[esconderAte] : undefined;
  }

  const estiloLinha =
    alturaLinha === null ? undefined : { height: `${alturaLinha}px` };

  const estiloCabecalho =
    alturaCabecalho === null ? undefined : { height: `${alturaCabecalho}px` };

  /** Altura mostrada no arraste: a nova, ou a medida antes do primeiro movimento. */
  const alturaEmArraste = alturaLinha ?? arrasteAltura?.alturaBase ?? null;

  /** A mesma etiqueta, para o arraste do cabeçalho. */
  const alturaCabecalhoEmArraste =
    alturaCabecalho ?? arrasteAltura?.alturaBase ?? null;

  /**
   * Alça de altura: faixa fina na borda de baixo da linha, com cursor
   * `row-resize`, que aparece no hover. Arrastar qualquer linha muda a altura de
   * todas. Fica dentro da primeira célula porque `<tr>` só aceita célula como
   * filho, e é posicionada pela `tr` (que é `relative`). Não é foco de teclado de
   * propósito: quem não usa mouse ajusta pelo menu "Altura", que faz o mesmo.
   */
  function alcaAltura(idLinha: string) {
    const arrastandoEsta = arrasteAltura?.idLinha === idLinha;
    return (
      <>
        <span
          aria-hidden="true"
          // Marca de alça: o "ajustar ao conteúdo" não pode medir ela achando que
          // é o conteúdo da célula (ver conteudoMedivel).
          data-alca="altura"
          title="Arraste para mudar a altura de todas as linhas"
          onMouseDown={(evento) => iniciarArrasteAltura(evento, idLinha)}
          // Mousedown e mouseup na alça viram clique na linha, e clique na linha
          // abre o registro: soltar o arraste não pode navegar.
          onClick={(evento) => evento.stopPropagation()}
          className={cn(
            // A área de pegar (8px, montada na borda: -bottom-1 h-2) é o dobro da
            // faixa que se vê. Com 4px só dentro da linha, mirar na borda pegava o
            // texto da célula e virava seleção de texto em vez de arraste: testado
            // no navegador, errar por 1px é o caso comum, não o raro. A parte
            // visível continua fina por dentro do gradiente.
            "absolute -bottom-1 left-0 z-10 h-2 w-full cursor-row-resize select-none",
            "bg-linear-to-b from-transparent from-25% via-faixa/40 via-50% to-transparent to-75%",
            "opacity-0 group-hover/linha:opacity-100",
            arrastandoEsta && "via-faixa opacity-100",
          )}
        />
        {arrastandoEsta && alturaEmArraste !== null ? (
          <span
            data-alca="altura"
            className="pointer-events-none absolute right-2 bottom-1 z-20 rounded bg-foreground px-1.5 py-0.5 text-legenda font-medium text-background tabular-nums"
          >
            {alturaEmArraste} px
          </span>
        ) : null}
      </>
    );
  }

  /**
   * Alça de altura do cabeçalho: mesma faixa da linha, na borda de baixo do
   * cabeçalho. Reaproveita o gesto inteiro passando `alvo: "cabecalho"`, então o
   * que muda é só qual preferência recebe o resultado.
   *
   * Mora na primeira `th` pelo mesmo motivo da linha (`<tr>` só aceita célula
   * como filho) e aparece no hover do cabeçalho, não no da linha.
   */
  function alcaAlturaCabecalho() {
    const arrastandoEsta = arrasteAltura?.alvo === "cabecalho";
    return (
      <>
        <span
          aria-hidden="true"
          data-alca="altura"
          title="Arraste para mudar a altura do cabeçalho"
          onMouseDown={(evento) =>
            iniciarArrasteAltura(evento, "cabecalho", "cabecalho")
          }
          onClick={(evento) => evento.stopPropagation()}
          className={cn(
            "absolute -bottom-1 left-0 z-20 h-2 w-full cursor-row-resize select-none",
            "bg-linear-to-b from-transparent from-25% via-faixa/40 via-50% to-transparent to-75%",
            "opacity-0 group-hover/cabecalho:opacity-100",
            arrastandoEsta && "via-faixa opacity-100",
          )}
        />
        {arrastandoEsta && alturaCabecalhoEmArraste !== null ? (
          <span
            data-alca="altura"
            className="pointer-events-none absolute right-2 bottom-1 z-20 rounded bg-foreground px-1.5 py-0.5 text-legenda font-medium text-background tabular-nums"
          >
            {alturaCabecalhoEmArraste} px
          </span>
        ) : null}
      </>
    );
  }

  /** Última coluna visível: a alça dela não pode transbordar para fora da tabela. */
  const idUltimaColuna =
    colunasVisiveis[colunasVisiveis.length - 1]?.id ?? undefined;

  const cabecalho = (
    <TableHeader>
      {table.getHeaderGroups().map((grupo) => (
        <TableRow
          key={grupo.id}
          style={estiloCabecalho}
          className={cn(
            "group/cabecalho hover:bg-transparent",
            // `relative` para a alça se posicionar pela faixa do cabeçalho, do
            // mesmo jeito que a alça da linha se posiciona pela `tr` dela.
            personalizavel && "relative",
          )}
        >
          {grupo.headers.map((header, indiceHeader) => {
            // Sem `alinharDireita` aqui: o cabeçalho não lê essa meta. Ela é
            // regra da célula (ver o corpo da tabela, mais abaixo).
            const podeReordenar =
              personalizavel && header.column.columnDef.meta?.fixa !== true;
            return (
              <TableHead
                key={header.id}
                data-coluna={header.column.id}
                style={
                  personalizavel
                    ? {
                        width: header.getSize(),
                        // Pilha DECRESCENTE da esquerda para a direita. A alça de
                        // largura é montada sobre a divisória e transborda 6px para
                        // dentro do cabeçalho vizinho; com `cabecalhoFixo` cada
                        // `th` é sticky com z-index próprio, e sem esta pilha o
                        // vizinho (que vem depois no DOM) pintaria em cima dessa
                        // metade e ela perderia o CLIQUE, não só a cor. Fica acima
                        // de 10 para o cabeçalho fixo continuar por cima do corpo.
                        zIndex: 10 + (grupo.headers.length - indiceHeader),
                      }
                    : undefined
                }
                draggable={podeReordenar}
                onDragStart={
                  podeReordenar
                    ? () => setArrastando(header.column.id)
                    : undefined
                }
                onDragEnd={
                  podeReordenar ? () => setArrastando(null) : undefined
                }
                onDragOver={
                  podeReordenar
                    ? (evento) => {
                        if (arrastando) evento.preventDefault();
                      }
                    : undefined
                }
                onDrop={
                  podeReordenar
                    ? () => {
                        if (arrastando) reordenar(arrastando, header.column.id);
                        setArrastando(null);
                      }
                    : undefined
                }
                className={cn(
                  // Centralizado é o padrão da tabela. O `text-center` também
                  // vence o `text-left` fixo do TableHead do shadcn porque o `cn`
                  // é tailwind-merge (conflito resolve pelo último).
                  //
                  // TODO cabeçalho centraliza, inclusive de coluna alinhada à
                  // direita. `alinharDireita` é regra da CÉLULA: dinheiro e
                  // quantidade vão à direita para a vírgula cair embaixo da
                  // vírgula, e rótulo não tem vírgula para alinhar. Quando o
                  // cabeçalho seguia a célula, "Valor" e "Ações" eram os únicos
                  // rótulos fora do centro numa fila de dez, e a régua do
                  // cabeçalho ficava torta.
                  // `min-h-9`, não `h-9`: com o rótulo quebrando, altura fixa
                  // decepava a segunda linha. Vira mínimo e o cabeçalho cresce.
                  // Quem quer altura igual em todo cabeçalho define no menu, e é
                  // aí que o `overflow-hidden` abaixo passa a valer.
                  "min-h-9 px-3 text-center text-detalhe font-medium text-muted-foreground",
                  // Peso do rótulo só quando a pessoa escolheu: sem escolha, o
                  // `font-medium` acima é o padrão do design.
                  pesoCabecalho !== null && CLASSES_PESO[pesoCabecalho],
                  alturaCabecalho !== null && "overflow-hidden py-0",
                  personalizavel && "relative",
                  podeReordenar && "cursor-grab active:cursor-grabbing",
                  arrastando === header.column.id && "opacity-50",
                  arrastando !== null &&
                    arrastando !== header.column.id &&
                    podeReordenar &&
                    "border-l-2 border-l-faixa",
                  cabecalhoFixoEfetivo &&
                    "sticky top-0 z-10 bg-background shadow-[inset_0_-1px_0_var(--color-border)]",
                  classesResponsivas(header),
                )}
              >
                {header.isPlaceholder ? null : header.column.getCanSort() ? (
                  <button
                    type="button"
                    onClick={header.column.getToggleSortingHandler()}
                    // Sem flex-row-reverse: com o cabeçalho centralizado, inverter
                    // a ordem punha o ícone de ordenação ANTES do rótulo só nas
                    // colunas de dinheiro ("⇅ Valor" contra "Vencimento ⇅").
                    // O ícone fica depois do texto em toda coluna.
                    className="inline-flex max-w-full min-w-0 items-center gap-1 select-none hover:text-foreground"
                  >
                    <span data-medir className={CLASSES_ROTULO}>
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                    </span>
                    <IconeOrdenacao direcao={header.column.getIsSorted()} />
                  </button>
                ) : (
                  // Coluna sem ordenação também precisa do span: o `whitespace-nowrap`
                  // que a TableHead do shadcn fixa é herdado, então sem ele aqui o
                  // rótulo continuaria em uma linha só e vazaria para a vizinha.
                  <span className={CLASSES_ROTULO}>
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
                  </span>
                )}

                {/* Uma alça por cabeçalho, na primeira coluna: ela atravessa a
                    largura toda da faixa, então repetir por coluna empilharia
                    N alças sobrepostas. */}
                {personalizavel && indiceHeader === 0
                  ? alcaAlturaCabecalho()
                  : null}

                {personalizavel && header.column.getCanResize() ? (
                  <span
                    role="separator"
                    aria-orientation="vertical"
                    // Marca de alça: o "ajustar ao conteúdo" não mede a alça (ver
                    // conteudoMedivel), senão cabeçalho de texto puro mediria 12px.
                    data-alca="largura"
                    aria-label={`Largura da coluna ${rotuloColuna(
                      header.column.id,
                      header.column.columnDef.header,
                      header.column.columnDef.meta,
                    )}`}
                    // Leitor de tela anuncia a largura ao focar e a cada seta.
                    aria-valuenow={Math.round(header.getSize())}
                    aria-valuemin={
                      header.column.columnDef.minSize ?? LARGURA_MINIMA
                    }
                    aria-valuemax={
                      header.column.columnDef.maxSize ?? LARGURA_MAXIMA
                    }
                    aria-valuetext={`${Math.round(header.getSize())} pixels`}
                    // Foco de teclado é obrigatório: a alça é a única forma de
                    // mudar largura, e sem mouse ela não existia.
                    tabIndex={0}
                    title="Arraste para mudar a largura. Duplo clique ajusta ao conteúdo."
                    onMouseDown={(evento) => {
                      // preventDefault mata duas coisas: a seleção de texto do
                      // cabeçalho e o arraste NATIVO de reordenar (a `th` é
                      // `draggable`), que roubaria o gesto de redimensionar.
                      evento.preventDefault();
                      evento.stopPropagation();
                      iniciarArrasteLargura(header.column, evento.clientX);
                    }}
                    onTouchStart={(evento) => {
                      evento.stopPropagation();
                      const toque = evento.touches[0];
                      if (toque === undefined) return;
                      iniciarArrasteLargura(header.column, toque.clientX);
                    }}
                    // Cinto e suspensório do preventDefault acima: se o navegador
                    // iniciar o drag de reordenar mesmo assim, ele para aqui.
                    draggable={false}
                    onDragStart={(evento) => {
                      evento.preventDefault();
                      evento.stopPropagation();
                    }}
                    onDoubleClick={(evento) => {
                      evento.preventDefault();
                      evento.stopPropagation();
                      ajustarAoConteudo([header.column.id]);
                    }}
                    onClick={(evento) => evento.stopPropagation()}
                    onKeyDown={(evento) =>
                      aoTeclarNaAlca(evento, header.column)
                    }
                    className={cn(
                      // 12px de área de pega (`w-3`) montada SOBRE a divisória
                      // (`-right-1.5`): 6px de cada lado, com a linha que a pessoa
                      // mira no CENTRO da área, não na borda dela. É o mesmo
                      // conserto que a alça de ALTURA levou (`-bottom-1 h-2`)
                      // depois de escapar com 4px presos dentro da linha: mirando
                      // na linha, errar por 1px é o caso comum, não o raro. O que
                      // se VÊ continua fino, pelo gradiente de 40% a 60%.
                      "absolute top-0 h-full w-3 cursor-col-resize touch-none select-none",
                      "bg-linear-to-r from-transparent from-40% via-50% to-transparent to-60%",
                      // Foco de teclado precisa de marca própria: 2px de linha
                      // âmbar num vão de 12px ninguém acha na tela.
                      "foco-anel-dentro",
                      // Na última coluna a alça fica DENTRO: transbordar ali sobra
                      // para fora da tabela e inventa 6px de rolagem horizontal.
                      header.column.id === idUltimaColuna
                        ? "right-0"
                        : "-right-1.5",
                      arrasteLargura?.idColuna === header.column.id
                        ? "via-faixa opacity-100"
                        : cn(
                            // Passar o mouse pelo cabeçalho já mostra onde ficam as
                            // divisórias (discreto), e a que está sob o mouse ou
                            // com foco de teclado acende em âmbar.
                            "via-border opacity-0 group-hover/cabecalho:opacity-100",
                            "hover:via-faixa focus-visible:via-faixa focus-visible:opacity-100",
                          ),
                    )}
                  />
                ) : null}
              </TableHead>
            );
          })}
        </TableRow>
      ))}
    </TableHeader>
  );

  const corpo = (
    <TableBody>
      {isLoading ? (
        Array.from({ length: qtdSkeleton }, (_, indiceLinha) => (
          <TableRow
            key={indiceLinha}
            // A altura escolhida vale no loading também, senão o layout pula
            // quando os dados chegam.
            style={estiloLinha}
            className={cn(
              "hover:bg-transparent",
              alturaLinha === null && "h-9",
            )}
          >
            {colunasVisiveis.map((coluna) => (
              <TableCell
                key={coluna.id}
                className={cn(
                  "px-3 text-center text-detalhe",
                  alturaLinha !== null && "py-0",
                  coluna.columnDef.meta?.esconderAte
                    ? CLASSES_ESCONDER[coluna.columnDef.meta.esconderAte]
                    : undefined,
                )}
              >
                <Skeleton
                  className={cn(
                    "h-4",
                    coluna.columnDef.meta?.alinharDireita === true
                      ? "ml-auto w-16"
                      : "mx-auto w-3/4",
                  )}
                />
              </TableCell>
            ))}
          </TableRow>
        ))
      ) : linhas.length > 0 ? (
        linhas.map((linha) => {
          const inteira = linhaInteira?.(linha.original);
          if (inteira !== null && inteira !== undefined) {
            return (
              <TableRow
                key={linha.id}
                className={cn(
                  "hover:bg-transparent",
                  classeDaLinha?.(linha.original),
                )}
              >
                <TableCell
                  colSpan={colunasVisiveis.length}
                  className="px-3 py-2 text-center text-detalhe whitespace-normal"
                >
                  {inteira}
                </TableCell>
              </TableRow>
            );
          }
          return (
            <React.Fragment key={linha.id}>
              <TableRow
                data-expandida={expansivel ? linha.getIsExpanded() : undefined}
                onClick={
                  onRowClick ? () => onRowClick(linha.original) : undefined
                }
                onKeyDown={
                  onRowClick
                    ? (evento) => {
                        if (evento.key === "Enter" || evento.key === " ") {
                          evento.preventDefault();
                          onRowClick(linha.original);
                        }
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
                style={estiloLinha}
                className={cn(
                  "hover:bg-muted/50",
                  alturaLinha === null && "h-9",
                  // A alça de altura é posicionada em relação à linha.
                  personalizavel && "group/linha relative",
                  onRowClick &&
                    "cursor-pointer foco-anel-dentro focus-visible:bg-muted/50",
                  classeDaLinha?.(linha.original),
                )}
              >
                {linha.getVisibleCells().map((celula, indiceCelula) => {
                  const alinharDireita =
                    celula.column.columnDef.meta?.alinharDireita === true;
                  const conteudo = flexRender(
                    celula.column.columnDef.cell,
                    celula.getContext(),
                  );
                  const naoTruncar =
                    celula.column.columnDef.meta?.naoTruncar === true;
                  const atomico =
                    celula.column.columnDef.meta?.atomico === true;
                  return (
                    <TableCell
                      key={celula.id}
                      // Marca a coluna na célula: é por aqui que o "ajustar ao
                      // conteúdo" acha o que medir.
                      data-coluna={celula.column.id}
                      className={cn(
                        "px-3 text-center text-detalhe",
                        alinharDireita && "text-right",
                        // Com altura fixa a célula não pode ter folga vertical:
                        // 28px de linha menos 16px de padding não caberia uma linha
                        // de texto. O `align-middle` do shadcn continua centralizando.
                        alturaLinha !== null && "py-0",
                        classesResponsivas(celula),
                        celula.column.columnDef.meta?.classeDaCelula?.(
                          linha.original,
                        ),
                      )}
                    >
                      {indiceCelula === 0 && personalizavel
                        ? alcaAltura(linha.id)
                        : null}
                      {naoTruncar && alturaLinha === null ? (
                        // Célula que monta o próprio layout, na altura automática:
                        // ela decide como cortar. Ganha três coisas que faltavam.
                        //
                        // `overflow-hidden` + `min-w-0`: era a AUSÊNCIA disso que
                        // fazia o conteúdo vazar por cima da coluna vizinha. Só o
                        // overflow não bastaria — item de grid/flex tem largura
                        // mínima automática igual ao conteúdo, então a caixa cresceria
                        // junto em vez de cortar.
                        //
                        // `whitespace-normal break-words`: desfaz o `nowrap` que a
                        // `TableCell` do shadcn fixa e que é HERDADO. Sem isso, uma
                        // coluna de TEXTO que só queria escapar do corte de uma linha
                        // (Centro de custo, Lançamento) pararia de vazar mas continuaria
                        // sem quebrar nunca. Quem não pode quebrar pede `atomico`.
                        // Célula que impõe o próprio `white-space` por dentro
                        // (CelulaDescricaoCategoria) não é afetada: o dela ganha.
                        <div className="min-w-0 overflow-hidden whitespace-normal break-words [&_.tabular-nums]:inline-block [&_.tabular-nums]:max-w-full [&_.tabular-nums]:truncate">
                          {conteudo}
                        </div>
                      ) : (
                        <div
                          // O que o "ajustar ao conteúdo" mede nesta coluna.
                          data-medir
                          // Altura fixa na `tr` funciona como MÍNIMO, não como
                          // máximo: sem limitar a altura aqui dentro, a célula de
                          // duas linhas continuaria empurrando a linha e nada ficaria
                          // do mesmo tamanho.
                          style={
                            alturaLinha === null
                              ? undefined
                              : atomico
                                ? { maxHeight: alturaLinha }
                                : {
                                    maxHeight: alturaLinha,
                                    // Corte ENTRE linhas com reticências, o mesmo que
                                    // a Descrição faz. Só `maxHeight` + overflow
                                    // hidden fatiaria a última linha no meio da
                                    // altura da letra, deixando meia palavra visível.
                                    ...corteEmLinhas(
                                      linhasNaAltura(alturaLinha),
                                    ),
                                  }
                          }
                          className={cn(
                            // Atômico (dinheiro, data, número, checkbox) é o único
                            // que fica em uma linha: `truncate` traz nowrap +
                            // reticências + overflow hidden de uma vez.
                            atomico && "truncate",
                            // Texto quebra. `whitespace-normal` é obrigatório porque
                            // a `TableCell` do shadcn tem `whitespace-nowrap` fixo e
                            // ele é HERDADO: sem desfazer aqui, tirar o truncate não
                            // faz o texto quebrar, faz virar uma linha só SEM corte,
                            // vazando por cima da coluna do lado. `break-words` é
                            // para o texto sem espaço (chave de acesso, URL), que
                            // quebra nenhuma resolve.
                            !atomico && "whitespace-normal break-words",
                            // Dinheiro, data e número não quebram nem quando a
                            // coluna aperta: cortam com reticências. Achados pelo
                            // `tabular-nums`, que a regra 3 do CLAUDE.md já obriga
                            // em dinheiro e que as datas do app seguem — assim vale
                            // para as colunas montadas à mão, sem depender de cada
                            // tela lembrar de marcar `atomico`. Código de documento
                            // usa `codigo-doc`, não `tabular-nums`, e segue
                            // quebrando (é onde "LAN-2026-0263 · parcela 2 de 6"
                            // precisa de duas linhas).
                            //
                            // `inline-block` + `max-w-full` porque `text-overflow`
                            // não corta elemento inline: sem isso o número passaria
                            // reto por baixo do overflow, sem as reticências.
                            !atomico &&
                              "[&_.tabular-nums]:inline-block [&_.tabular-nums]:max-w-full [&_.tabular-nums]:truncate",
                            // Contenção vale sempre, não só na altura fixa: é ela
                            // que impede o vazamento na altura automática.
                            "min-w-0 overflow-hidden",
                          )}
                          // Tooltip só onde pode ter sobrado texto escondido. Com o
                          // texto quebrando na altura automática ele está todo à
                          // vista, e tooltip repetindo o que se lê é ruído.
                          title={
                            atomico || alturaLinha !== null
                              ? tituloDaCelula(celula)
                              : undefined
                          }
                        >
                          {conteudo}
                        </div>
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
              {linhaExpandida && linha.getIsExpanded() ? (
                <TableRow
                  data-linha-expandida={linha.id}
                  className="bg-surface hover:bg-surface"
                >
                  <TableCell
                    colSpan={linha.getVisibleCells().length}
                    className="p-0 whitespace-normal"
                  >
                    {linhaExpandida(linha.original)}
                  </TableCell>
                </TableRow>
              ) : null}
            </React.Fragment>
          );
        })
      ) : (
        <TableRow className="hover:bg-transparent">
          <TableCell
            colSpan={colunasVisiveis.length}
            className="h-32 text-center text-detalhe text-muted-foreground"
          >
            {emptyState ?? "Nenhum registro encontrado"}
          </TableCell>
        </TableRow>
      )}
    </TableBody>
  );

  /**
   * Pé com os totais. Só existe quando a tela passou `rodape` E há linha na
   * página: somar zero linha não informa nada e ainda ocuparia altura.
   */
  const pe =
    rodape && table.getRowModel().rows.length > 0 ? (
      <tfoot data-slot="table-footer" className="border-t border-border">
        <TableRow className="bg-surface hover:bg-surface">
          {colunasVisiveis.map((coluna) => (
            <TableCell
              key={coluna.id}
              data-coluna={coluna.id}
              className={cn(
                "h-9 py-0 font-medium",
                coluna.columnDef.meta?.alinharDireita === true &&
                  "text-right tabular-nums",
                // Com a tabela rolando por dentro, o total fica à vista embaixo,
                // como o cabeçalho fica em cima.
                cabecalhoFixo &&
                  "sticky bottom-0 z-10 bg-surface shadow-[inset_0_1px_0_var(--color-border)]",
                coluna.columnDef.meta?.classeDoRodape,
              )}
              style={personalizavel ? { width: coluna.getSize() } : undefined}
            >
              {rodape[coluna.id] ?? null}
            </TableCell>
          ))}
        </TableRow>
      </tfoot>
    ) : null;

  const tabela = (
    // A altura desce por contexto porque o corte do texto é decidido dentro da
    // célula, e a célula é montada pela TELA (columnDef.cell): não há por onde
    // passar prop daqui até lá (ver useAlturaLinhaTabela).
    <ContextoAlturaLinha.Provider value={alturaLinha}>
      <table
        ref={refTabela}
        data-slot="table"
        className={cn(
          "w-full caption-bottom text-sm",
          personalizavel && "table-fixed",
        )}
      >
        {cabecalho}
        {corpo}
        {pe}
      </table>
    </ContextoAlturaLinha.Provider>
  );

  /**
   * Linha guia do arraste de largura: desce a tabela inteira mostrando onde a
   * divisória vai cair, com a largura em px na etiqueta. É o retorno que faltava
   * (antes só a tira de 6px pintava de âmbar) e o mesmo que a alça de ALTURA já
   * dava, para o app não ter dois pesos.
   *
   * `left`, `height`, o texto da etiqueta e o `top` dela são escritos pelo GESTO,
   * direto no DOM: é o que mantém o gesto sem re-renderizar a tabela. A guia sai da
   * borda MEDIDA da `th` e a etiqueta gruda no cabeçalho que está à vista (ver
   * medirNaTela). Nasce com altura 0 para não piscar no lugar errado antes do
   * primeiro desenho (o gesto começa antes de ela existir, então quem a posiciona
   * na montagem é o efeito que chama `redesenhar`). Não rouba
   * gesto de ninguém (nem da alça de altura, que fica na borda de baixo da linha)
   * porque é `pointer-events-none`.
   */
  const guiaLargura =
    arrasteLargura !== null ? (
      <div
        ref={refGuia}
        aria-hidden="true"
        // Marca para o teste achar a guia e a etiqueta: linha guia não tem papel
        // acessível nenhum (é decoração do gesto, por isso `aria-hidden`), então
        // não há role nem nome por onde pegá-la.
        data-guia="largura"
        style={{ left: 0, height: 0 }}
        className="pointer-events-none absolute top-0 z-30 w-px bg-faixa"
      >
        <span
          ref={refRotuloGuia}
          data-guia="rotulo"
          // `top-1` é só o lugar de partida: o efeito roda depois da pintura e é
          // ele que gruda a etiqueta embaixo do cabeçalho visível. Sem isto a
          // etiqueta apareceria um quadro no topo da tabela.
          className="absolute top-1 left-1 rounded bg-foreground px-1.5 py-0.5 text-legenda font-medium whitespace-nowrap text-background tabular-nums"
        />
      </div>
    ) : null;

  return (
    <div
      ref={refBlocoTabela}
      className={cn(
        "flex max-w-full flex-col gap-2",
        // Enquanto arrasta, o cursor não muda de cara ao sair da alça e o texto da
        // tabela não é selecionado sem querer.
        arrasteAltura !== null && "cursor-row-resize select-none",
        arrasteLargura !== null && "cursor-col-resize select-none",
      )}
      style={
        larguraTabelaEfetiva === null
          ? undefined
          : { width: `${larguraTabelaEfetiva}%` }
      }
    >
      {temBarra && (
        <BlocoFiltros
          campos={[
            // A busca da tabela é o mesmo canônico das telas, e não uma cópia do
            // Input com lupa: ela precisa do rótulo em cima e do trilho duplo
            // igual às outras, senão seria o único campo da barra fora do prumo.
            ...(colunaBusca
              ? [
                  {
                    id: ID_BUSCA_TABELA,
                    rotulo: "Busca",
                    fixo: true,
                    elemento: (
                      <FiltroBusca
                        valor={
                          (colunaBusca.getFilterValue() as
                            | string
                            | undefined) ?? ""
                        }
                        onValorChange={(texto) => {
                          colunaBusca.setFilterValue(texto);
                          // Ver o comentário de `buscaArvoreTexto`: só a
                          // árvore lê este espelho, para decidir o `expanded`
                          // do render seguinte.
                          if (arvoreAtiva) setBuscaArvoreTexto(texto);
                        }}
                        placeholder={searchPlaceholder ?? "Buscar"}
                      />
                    ),
                  },
                ]
              : []),
            // No celular só a busca fica à vista: o resto vai para a gaveta.
            // No celular só o que é `fixo` fica à vista (a busca, que nas telas
            // com paginação no servidor vem por aqui): o resto vai para a gaveta.
            ...(filtros ?? [])
              .filter((filtro) =>
                soCartoes ? filtro.fixo === true : filtroVisivel(filtro.id),
              )
              .map((filtro) => ({
                id: filtro.id,
                rotulo: filtro.rotulo,
                elemento: filtro.elemento,
                fixo: filtro.fixo,
              })),
          ]}
          personalizacao={soCartoes ? undefined : personalizacaoFiltros}
          acoesEsquerda={
            temFiltroAtivo ||
            toolbar !== undefined ||
            arvoreAtiva ||
            (soCartoes && filtrosGaveta.length > 0) ? (
              <>
                {soCartoes && filtrosGaveta.length > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setFiltrosAbertos(true)}
                  >
                    <ListFilter />
                    Filtros
                    {qtdFiltrosAtivos > 0 ? (
                      <span className="rounded-full bg-primary px-1.5 text-legenda text-primary-foreground tabular-nums">
                        {qtdFiltrosAtivos}
                      </span>
                    ) : null}
                  </Button>
                ) : null}
                {/*
                  Só aparece com filtro ativo. Botão morto em toda tela do app é
                  ruído, e a presença dele já avisa que a lista está filtrada, que
                  é metade do problema que ele resolve.
                */}
                {temFiltroAtivo ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={limparFiltros}
                  >
                    <FilterX />
                    Limpar filtros
                  </Button>
                ) : null}
                {arvoreAtiva ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => table.toggleAllRowsExpanded()}
                  >
                    {table.getIsAllRowsExpanded()
                      ? "Recolher tudo"
                      : "Expandir tudo"}
                  </Button>
                ) : null}
                {toolbar}
              </>
            ) : undefined
          }
          acoesDireita={
            (personalizavel && !soCartoes) || exportar !== undefined ? (
              <>
                {/* Altura e colunas são da tabela: no celular não há tabela. */}
                {personalizavel && !soCartoes && (filtros ?? []).length > 0 && (
                  <MenuFiltros
                    filtros={(filtros ?? []).map((filtro) => ({
                      id: filtro.id,
                      rotulo: filtro.rotulo,
                      fixo: filtro.fixo,
                      visivel: filtroVisivel(filtro.id),
                    }))}
                    onAlternar={alternarFiltro}
                  />
                )}
                {personalizavel && !soCartoes && (
                  <MenuAltura
                    altura={alturaLinha}
                    onEscolher={aplicarAltura}
                    alturaCabecalho={alturaCabecalho}
                    onEscolherCabecalho={aplicarAlturaCabecalho}
                    peso={pesoCabecalho}
                    onEscolherPeso={aplicarPesoCabecalho}
                  />
                )}
                {personalizavel && !soCartoes && (
                  <MenuColunas
                    colunas={colunasDoMenu}
                    onRestaurarPadrao={restaurarPadrao}
                    foraDoPadrao={foraDoPadrao}
                    onAjustarLarguras={ajustarTodasAoConteudo}
                  />
                )}
                {exportar && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportando}
                    onClick={exportar}
                  >
                    {exportando ? (
                      <LoaderCircle
                        className="size-4 animate-spin"
                        aria-hidden
                      />
                    ) : (
                      <FileSpreadsheet />
                    )}
                    Exportar Excel
                  </Button>
                )}
              </>
            ) : undefined
          }
        />
      )}

      {soCartoes ? null : (
        <div
          ref={refAreaTabela}
          className={cn(
            "relative",
            cartoesLigados && celular === null && "max-md:hidden",
            editandoTamanho &&
              "rounded-md outline-1 outline-offset-4 outline-muted-foreground/50 outline-dashed",
          )}
        >
          {cabecalhoFixoEfetivo ? (
            // `relative` é o que dá à linha guia do arraste um lugar de onde sair (a
            // guia mede em px a partir da borda esquerda da tabela).
            <div
              className="relative overflow-auto rounded-md border border-border"
              style={
                alturaTabelaEfetiva !== null
                  ? { height: alturaTabelaEfetiva }
                  : { maxHeight: alturaMaxima ?? ALTURA_MAXIMA_PADRAO }
              }
            >
              {tabela}
              {guiaLargura}
            </div>
          ) : (
            <div className="overflow-hidden rounded-md border border-border">
              <div
                data-slot="table-container"
                className="relative w-full overflow-x-auto"
              >
                {tabela}
                {guiaLargura}
              </div>
            </div>
          )}
          {editandoTamanho ? (
            <>
              <span
                aria-hidden
                className="absolute top-2 -right-3 bottom-4 z-20 w-2 cursor-ew-resize rounded-sm bg-muted-foreground/30 hover:bg-ring/60"
                onPointerDown={(e) => iniciarTamanhoTabela(e, "direita")}
              />
              <span
                aria-hidden
                className="absolute right-4 -bottom-3 left-2 z-20 h-2 cursor-ns-resize rounded-sm bg-muted-foreground/30 hover:bg-ring/60"
                onPointerDown={(e) => iniciarTamanhoTabela(e, "baixo")}
              />
              <span
                aria-hidden
                className="absolute -right-3 -bottom-3 z-20 size-4 cursor-nwse-resize rounded-sm border-r-2 border-b-2 border-muted-foreground hover:border-ring"
                onPointerDown={(e) => iniciarTamanhoTabela(e, "canto")}
              />
              <div className="absolute -top-3 right-2 z-20 flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-legenda text-muted-foreground shadow-sm print:hidden">
                <span className="tabular-nums">
                  {previaTabela
                    ? `${previaTabela.largura === null ? 100 : Math.round(previaTabela.largura)}% · ${previaTabela.altura === null ? "altura da tela" : `${previaTabela.altura} px`}`
                    : "Tabela: puxe a borda direita, a de baixo ou o canto"}
                </span>
                {alturaTabela !== null || larguraTabela !== null ? (
                  <button
                    type="button"
                    className="rounded-sm px-1 hover:bg-surface hover:text-foreground"
                    onClick={() =>
                      aplicarPreferencia({
                        alturaTabela: null,
                        larguraTabela: null,
                      })
                    }
                  >
                    Tamanho padrão
                  </button>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      )}

      {/*
        Antes de hidratar (`celular === null`) saem os dois e o CSS escolhe, para
        o celular não piscar a tabela. Depois, só um.
      */}
      {cartoesLigados && celular !== false ? (
        <div className={cn(celular === null && "md:hidden")}>
          <DataTableCartoes
            linhas={linhas}
            papeis={papeisCartao}
            rotuloDe={(coluna) =>
              rotuloColuna(
                coluna.id,
                coluna.columnDef.header,
                coluna.columnDef.meta,
              )
            }
            isLoading={isLoading}
            emptyState={emptyState}
            onRowClick={onRowClick}
            linhaExpandida={linhaExpandida}
            linhaInteira={linhaInteira}
            rodape={rodape}
            colunas={colunasVisiveis}
            selecaoTodos={(() => {
              const cabecalhoSelecao = table
                .getFlatHeaders()
                .find((header) => header.column.id === ID_COLUNA_SELECAO);
              return cabecalhoSelecao
                ? flexRender(
                    cabecalhoSelecao.column.columnDef.header,
                    cabecalhoSelecao.getContext(),
                  )
                : undefined;
            })()}
          />
        </div>
      ) : null}

      {soCartoes && filtrosGaveta.length > 0 ? (
        // `&& soCartoes`: girar o tablet para a largura de computador desmonta a
        // gaveta, e sem isto ela voltaria aberta sozinha ao girar de volta.
        <Sheet
          open={filtrosAbertos && soCartoes}
          onOpenChange={setFiltrosAbertos}
        >
          <SheetContent
            side="bottom"
            className="max-h-[85vh] gap-0 overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)]"
            // O X do shadcn diz "Close" ao leitor de tela; o nosso fala português.
            showCloseButton={false}
          >
            <SheetHeader className="flex-row items-center justify-between">
              <SheetTitle>Filtros</SheetTitle>
              <SheetClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Fechar filtros"
                >
                  <X />
                </Button>
              </SheetClose>
              <SheetDescription className="sr-only">
                Filtros da listagem
              </SheetDescription>
            </SheetHeader>
            {/* Todos os filtros, não só os da barra: no celular não existe o
                menu "Filtros" para ligar o que está escondido. Cada campo ocupa
                a largura toda, por cima da largura escolhida no computador. */}
            <div className="flex flex-col gap-3 px-4 pb-4 [&>*]:w-full! [&>*]:max-w-none!">
              {filtrosGaveta.map((filtro) => (
                <ContextoRotuloFiltro.Provider
                  key={filtro.id}
                  value={filtro.rotulo}
                >
                  {filtro.elemento}
                </ContextoRotuloFiltro.Provider>
              ))}
            </div>
            <div className="sticky bottom-0 flex gap-2 border-t border-border bg-background px-4 py-3">
              {temFiltroAtivo ? (
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={limparFiltros}
                >
                  <FilterX />
                  Limpar
                </Button>
              ) : null}
              <Button
                type="button"
                className="flex-1"
                onClick={() => setFiltrosAbertos(false)}
              >
                Ver {totalRegistros} resultado{totalRegistros === 1 ? "" : "s"}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      ) : null}

      {semPaginas ? null : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-detalhe text-muted-foreground tabular-nums">
            {de} a {ate} de {totalRegistros}
          </p>
          <div className="flex items-center gap-4">
            {soCartoes ? null : (
              <div className="flex items-center gap-2 max-md:hidden">
                <span className="text-detalhe text-muted-foreground">
                  Linhas por página
                </span>
                <Combobox
                  valor={String(tamanhoPagina)}
                  onValorChange={(valor) =>
                    aoMudarPaginacao({ pageIndex: 0, pageSize: Number(valor) })
                  }
                  opcoes={TAMANHOS_PAGINA.map((tamanho) => ({
                    valor: String(tamanho),
                    rotulo: String(tamanho),
                  }))}
                  size="sm"
                  className="w-[4.5rem] text-detalhe"
                  ariaLabel="Linhas por página"
                />
              </div>
            )}
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
                aria-label="Página anterior"
              >
                <ChevronLeft />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
                aria-label="Próxima página"
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Marca de célula vazia: nunca deixar buraco cru na tabela. */
export function CelulaVazia() {
  return (
    <span aria-label="não informado" className="text-muted-foreground">
      —
    </span>
  );
}

/**
 * Helper para coluna monetária: célula com MoneyText,
 * cabeçalho e células alinhados à direita.
 */
export function colunaDinheiro<TData>(
  accessorKey: string,
  header: string,
  extra?: Partial<ColumnDef<TData, unknown>>,
): ColumnDef<TData, unknown> {
  return {
    accessorKey,
    header,
    size: 140,
    cell: ({ getValue }) => {
      const valor = getValue();
      return (
        <MoneyText
          valor={
            typeof valor === "number" || typeof valor === "string"
              ? valor
              : null
          }
        />
      );
    },
    ...extra,
    meta: { alinharDireita: true, atomico: true, ...extra?.meta },
  };
}

/**
 * Helper para coluna de data: dd/mm/aaaa, largura fixa, tabular-nums, e
 * travessão quando não há data. Recebe o formatador para não acoplar o
 * canônico ao fuso (quem chama passa `formatarData`).
 */
export function colunaData<TData>(
  accessorKey: string,
  header: string,
  formatar: (valor: string) => string,
  extra?: Partial<ColumnDef<TData, unknown>>,
): ColumnDef<TData, unknown> {
  return {
    accessorKey,
    header,
    size: 116,
    cell: ({ getValue }) => {
      const valor = getValue();
      if (typeof valor !== "string" || valor === "") return <CelulaVazia />;
      const texto = formatar(valor);
      return texto === "" ? (
        <CelulaVazia />
      ) : (
        <span className="tabular-nums">{texto}</span>
      );
    },
    ...extra,
    meta: { atomico: true, ...extra?.meta },
  };
}

/** Helper para coluna de texto: quebra em linha, com travessão no vazio. */
export function colunaTexto<TData>(
  accessorKey: string,
  header: string,
  extra?: Partial<ColumnDef<TData, unknown>>,
): ColumnDef<TData, unknown> {
  return {
    accessorKey,
    header,
    size: 180,
    cell: ({ getValue }) => {
      const valor = getValue();
      if (typeof valor !== "string" || valor.trim() === "")
        return <CelulaVazia />;
      return valor;
    },
    ...extra,
  };
}

/** Helper para coluna numérica inteira (contagem): direita, tabular-nums. */
export function colunaNumero<TData>(
  accessorKey: string,
  header: string,
  extra?: Partial<ColumnDef<TData, unknown>>,
): ColumnDef<TData, unknown> {
  return {
    accessorKey,
    header,
    size: 110,
    cell: ({ getValue }) => {
      const valor = getValue();
      if (typeof valor !== "number") return <CelulaVazia />;
      return <span className="tabular-nums">{valor}</span>;
    },
    ...extra,
    meta: { alinharDireita: true, atomico: true, ...extra?.meta },
  };
}
