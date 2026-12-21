"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Check,
  CheckCheck,
  ClipboardCopy,
  ExternalLink,
  Eye,
  Filter,
  Inbox,
  Link2,
  Paperclip,
  PenLine,
} from "lucide-react";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { toast } from "@/components/canonicos/toast";
import { semDerrubarSucesso } from "@/components/canonicos/acao-sem-silencio";

import {
  BotaoEspelho,
  CelulaDescricaoCategoria,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroMes,
  FiltroPeriodo,
  FiltroSelect,
  FiltroSelectMulti,
  FiltroValor,
  GradeKpis,
  KPICard,
  MoneyText,
  SeloObservacoes,
  StatusBadge,
  type FiltroConfiguravel,
  type OpcaoFiltro,
} from "@/components/canonicos";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatarBRL, formatarData, formatarMesAno } from "@/lib/formatadores";
import {
  aprovarParcela,
  aprovarParcelasEmLote,
  revisarParcela,
  revisarParcelasEmLote,
} from "@/modules/financeiro/aprovacao-pagamentos/actions";
import {
  mensagemAprovacao,
  urlTelaInteira,
} from "@/modules/financeiro/aprovacao-pagamentos/link-aprovacao";
import type {
  ParcelaForaDaFila,
  ParcelaPendente,
  ParcelasIncompletas,
  ResumoFora,
} from "@/modules/financeiro/aprovacao-pagamentos/queries";
import { CONFERENCIA } from "@/modules/financeiro/aprovacao-pagamentos/rotulos";
import {
  ORIGENS_LANCAMENTO,
  ROTULO_ORIGEM_LANCAMENTO,
  rotuloOrigemLancamento,
} from "@/modules/financeiro/lancamentos/schemas";
import type { ContaBancariaOpcao } from "@/modules/financeiro/pagamentos/queries";
import {
  dentroDaFaixaValor,
  dentroDoPeriodo,
  mesmoMesReferencia,
  opcoesDeNomes,
  usePaginacaoCliente,
} from "@/modules/_shared/filtros-cliente";
import { filtrarFacetado, juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { rotuloParcela } from "@/modules/financeiro/_shared/formato";
import { cn } from "@/lib/utils";
import { useTelaCelular } from "@/lib/use-tela-celular";
import { textoDestino } from "@/modules/_shared/destino-pagamento";
import { AprovarDialog } from "./aprovar-dialog";
import { DestinoPagamentoTexto } from "./destino-pagamento";
import { FilaCelular } from "./fila-celular";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";

/** Aviso de nota fiscal da OC de origem: não bloqueia aprovar, só informa. */
const OPCOES_NOTA = [
  { valor: "sem", rotulo: "Sem nota fiscal" },
  { valor: "com", rotulo: "Com nota fiscal" },
];

/**
 * Origem do lançamento, do mesmo catálogo do módulo de lançamentos. Antes eram
 * duas opções ("Ordem de compra" e "Manual") e o filtro de "Manual" era
 * `origem !== 'oc'`: desde o Bloco 8a a fila também recebe o líquido da folha,
 * a guia de imposto e o adiantamento, e chamar isso de "Manual" na tela onde se
 * autoriza dinheiro sair esconde de onde o valor veio.
 */
const OPCOES_ORIGEM: OpcaoFiltro[] = ORIGENS_LANCAMENTO.map((valor) => ({
  valor,
  rotulo: ROTULO_ORIGEM_LANCAMENTO[valor],
}));

export interface FilaAprovacaoProps {
  parcelas: ParcelaPendente[];
  /** O que está fora da fila por lançamento incompleto (estado vazio honesto). */
  incompletas: ParcelasIncompletas;
  /** Parcelas devolvidas para ajuste: saíram da fila, seguem na previsão. */
  emRevisao: ResumoFora;
  /** Aprovadas cuja data autorizada ainda não chegou. */
  aguardandoData: ResumoFora;
  /** Fora da fila só porque ninguém escolheu a conta bancária ainda. */
  aguardandoConta: ResumoFora;
  /** Contas ativas, para trocar a conta na hora de aprovar. */
  contas: ContaBancariaOpcao[];
  podeAprovar: boolean;
  /** Permissão de desaprovar: é ela que libera mandar para revisão. */
  podeRevisar: boolean;
  /** Para a personalização de colunas não vazar entre pessoas no navegador. */
  idUsuario: string;
  /**
   * Parcelas apontadas por um link de aprovação (o que se manda no WhatsApp).
   * Vazio na navegação normal pelo menu. Com conteúdo, a fila mostra só essas.
   */
  parcelasDoLink: string[];
  /** Parcelas do link que já saíram da fila, com o motivo, para o aviso. */
  foraDaFila: ParcelaForaDaFila[];
}

/** O que está sendo aprovado ou revisado: uma linha, ou a seleção inteira. */
type Alvo = { tipo: "linha"; parcela: ParcelaPendente } | { tipo: "lote" };

/**
 * Descrição do estado vazio. "Nada aqui" sozinho manda o usuário procurar um
 * botão de "enviar para aprovação" que não existe: o que segura parcela fora da
 * fila é lançamento incompleto, e é isso que a tela diz.
 */
function descricaoVazia(incompletas: ParcelasIncompletas): string {
  if (incompletas.parcelas === 0) {
    return `Parcelas de dinheiro e cartão de crédito não passam por aqui: elas vão direto para Pagamentos e ficam na aba "${CONFERENCIA.aba}", só para conferência.`;
  }
  const plural = incompletas.parcelas > 1;
  return `${incompletas.parcelas} parcela${plural ? "s" : ""} de ${formatarBRL(
    incompletas.valor,
  )} está${plural ? "o" : ""} em ${
    incompletas.lancamentos > 1
      ? `${incompletas.lancamentos} lançamentos incompletos`
      : "um lançamento incompleto"
  }: as parcelas precisam somar o valor do lançamento para entrar na fila.`;
}

/**
 * Onde a parcela do link foi parar, em uma frase. O link fica dias parado no
 * WhatsApp, então "não encontrei" é a resposta errada: quem abre precisa saber se
 * o pagamento já andou ou se travou.
 */
function explicacaoFora(parcela: ParcelaForaDaFila): string {
  if (parcela.naoEncontrada) {
    return "não foi encontrado: pode ter sido excluído, ou você não tem acesso a ele";
  }
  switch (parcela.status) {
    case "aprovado":
      return "já está aprovado";
    case "pago":
      return "já foi pago";
    case "em_revisao":
      return "voltou para revisão e está sendo ajustado";
    case "cancelado":
      return "foi cancelado";
    case "pendente":
      // Pendente e fora da fila só acontece por lançamento sem conta bancária
      // escolhida ou incompleto: são as duas travas de listarParcelasPendentes.
      return "ainda não está aprovável: falta escolher a conta bancária no lançamento, ou as parcelas não somam o valor dele";
    default:
      return "não está mais na fila de aprovação";
  }
}

/** Soma o valor das parcelas, em centavos para não arrastar erro de float. */
function somarValores(parcelas: ParcelaPendente[]): number {
  const centavos = parcelas.reduce(
    (total, parcela) => total + Math.round(parcela.valor * 100),
    0,
  );
  return centavos / 100;
}

/** Célula do centro de custo: um nome, ou "Rateado" com a composição no tooltip. */
function CelulaCentroCusto({ parcela }: { parcela: ParcelaPendente }) {
  const { rateios } = parcela;
  if (rateios.length === 0) {
    return <span className="text-muted-foreground">-</span>;
  }
  if (rateios.length === 1) return <span>{rateios[0].nome}</span>;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-help underline decoration-dotted underline-offset-2">
          Rateado ({rateios.length})
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        <div className="flex flex-col gap-0.5">
          {rateios.map((rateio, indice) => (
            <span key={`${rateio.nome}-${indice}`} className="tabular-nums">
              {rateio.nome}: {formatarBRL(rateio.valor)}
            </span>
          ))}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Fila de aprovação de pagamentos: parcelas a pagar aguardando aval.
 *
 * Aprovar abre o modal da data: aprovar é autorizar o pagamento para um dia, e
 * sem escolha a data cai no vencimento da parcela. Revisar devolve a parcela
 * para quem lançou, com motivo obrigatório, sem cancelar nada: o lançamento
 * continua vivo e continua contando na previsão de caixa.
 *
 * Clicar na linha (fora dos botões) abre o painel de conferência somente
 * leitura, com o lançamento inteiro e navegação entre os itens da fila.
 *
 * A tabela traz mais colunas do que mostra: o padrão visível é enxuto e o
 * usuário liga o resto no menu "Colunas", com largura e ordem guardadas no
 * navegador.
 */
export function FilaAprovacao({
  parcelas,
  incompletas,
  emRevisao,
  aguardandoData,
  aguardandoConta,
  contas,
  podeAprovar,
  podeRevisar,
  idUsuario,
  parcelasDoLink,
  foraDaFila,
}: FilaAprovacaoProps) {
  const router = useRouter();
  const pathname = usePathname();
  const celular = useTelaCelular();
  const [selecionadas, setSelecionadas] = React.useState<Set<string>>(
    new Set(),
  );
  const [alvoAprovacao, setAlvoAprovacao] = React.useState<Alvo | null>(null);
  const [alvoRevisao, setAlvoRevisao] = React.useState<Alvo | null>(null);
  const [filtroBusca, setFiltroBusca] = useFiltroSessao("filtroBusca", "");
  const [filtroConta, setFiltroConta] = useFiltroSessao("filtroConta", "");
  const [filtroCategoria, setFiltroCategoria] = useFiltroSessao(
    "filtroCategoria",
    "",
  );
  const [filtroFornecedor, setFiltroFornecedor] = useFiltroSessao(
    "filtroFornecedor",
    "",
  );
  const [filtroCentroCusto, setFiltroCentroCusto] = useFiltroSessao(
    "filtroCentroCusto",
    "",
  );
  const [filtroForma, setFiltroForma] = useFiltroSessao("filtroForma", "");
  const [filtroOrigem, setFiltroOrigem] = useFiltroSessao("filtroOrigem", "");
  const [filtroNota, setFiltroNota] = useFiltroSessao("filtroNota", "");
  const [filtroMes, setFiltroMes] = useFiltroSessao("filtroMes", "");
  const [filtroValorDe, setFiltroValorDe] = useFiltroSessao(
    "filtroValorDe",
    "",
  );
  const [filtroValorAte, setFiltroValorAte] = useFiltroSessao(
    "filtroValorAte",
    "",
  );
  const [filtroVencDe, setFiltroVencDe] = useFiltroSessao("filtroVencDe", "");
  const [filtroVencAte, setFiltroVencAte] = useFiltroSessao(
    "filtroVencAte",
    "",
  );
  const { paginacao, setPaginacao, zerarPagina } = usePaginacaoCliente();

  const filtrando =
    filtroBusca.trim() !== "" ||
    filtroConta !== "" ||
    filtroCategoria !== "" ||
    filtroFornecedor !== "" ||
    filtroCentroCusto !== "" ||
    filtroForma !== "" ||
    filtroOrigem !== "" ||
    filtroNota !== "" ||
    filtroMes !== "" ||
    filtroValorDe !== "" ||
    filtroValorAte !== "" ||
    filtroVencDe !== "" ||
    filtroVencAte !== "";

  /**
   * A fila depois dos filtros. Tudo o que é seleção, lote, KPI e navegação do
   * painel trabalha em cima desta lista: aprovar em lote não pode alcançar linha
   * que a pessoa não está vendo.
   */
  const { linhas: visiveis, opcoes } = React.useMemo(() => {
    // O link é recorte, não filtro: vem antes de tudo e não aparece na barra de
    // filtros. Quem abriu um link não quer aprovar por engano a parcela vizinha.
    const doLink = parcelasDoLink.length > 0 ? new Set(parcelasDoLink) : null;
    // No celular o link não mostra barra de filtros, então filtro guardado na
    // sessão esconderia parcela do link sem ninguém ver por quê (e o estado
    // vazio diria que elas saíram da fila). Lá o recorte do link é a lista toda.
    const soLink = doLink !== null && celular === true;
    const recorte = doLink
      ? parcelas.filter((parcela) => doLink.has(parcela.id))
      : parcelas;
    const sel = (valor: string) => (soLink ? [] : selecaoMulti(valor));
    // Facetado: cada seletor só oferece o que existe na fila filtrada pelos
    // outros (ver `_shared/filtros-facetados`). Busca, mês, valor e vencimento
    // entram livres.
    return filtrarFacetado(
      recorte,
      {
        conta: { selecionados: sel(filtroConta), chave: (p) => p.contaBancariaId },
        categoria: { selecionados: sel(filtroCategoria), chave: (p) => p.categoriaNome ?? "" },
        fornecedor: { selecionados: sel(filtroFornecedor), chave: (p) => p.fornecedorNome },
        centroCusto: {
          selecionados: sel(filtroCentroCusto),
          chave: (p) => p.rateios.map((rateio) => rateio.nome),
        },
        forma: { selecionados: sel(filtroForma), chave: (p) => p.formaPagamentoNome ?? "" },
        // Igualdade exata: "Manual" agora quer dizer manual, não "tudo que não
        // é ordem de compra". Filtrar por folha, guia ou adiantamento é o
        // motivo de o seletor existir nesta tela.
        origem: { selecionados: sel(filtroOrigem), chave: (p) => p.origem },
        nota: {
          selecionados: filtroNota === "sem" || filtroNota === "com" ? sel(filtroNota) : [],
          chave: (p) => (p.semNota ? "sem" : "com"),
        },
      },
      soLink
        ? []
        : [
            (parcela) =>
              mesmoMesReferencia(parcela.mesCompetencia, filtroMes) &&
              dentroDaFaixaValor(parcela.valor, filtroValorDe, filtroValorAte) &&
              dentroDoPeriodo(parcela.dataVencimento, filtroVencDe, filtroVencAte),
            // Busca universal (src/lib/busca.ts): tudo o que a parcela carrega.
            (parcela) =>
              casaBusca(
                textoPesquisavel(
                  parcela.lancamentoNumero,
                  parcela.lancamentoDescricao,
                  parcela.observacoes,
                  parcela.fornecedorNome,
                  parcela.origem,
                  parcela.origemNumero,
                  parcela.categoriaNome,
                  parcela.formaPagamentoNome,
                  parcela.contaBancariaNome,
                  textoDestino(parcela.destino),
                  parcela.rateios.map((rateio) => rateio.nome),
                  { valor: parcela.valor },
                  { data: parcela.dataVencimento },
                  { data: parcela.dataProgramada },
                  { data: parcela.dataCompra },
                  { mes: parcela.mesCompetencia },
                ),
                filtroBusca,
              ),
          ],
    );
  }, [
    parcelas,
    parcelasDoLink,
    celular,
    filtroBusca,
    filtroConta,
    filtroCategoria,
    filtroFornecedor,
    filtroCentroCusto,
    filtroForma,
    filtroOrigem,
    filtroNota,
    filtroMes,
    filtroValorDe,
    filtroValorAte,
    filtroVencDe,
    filtroVencAte,
  ]);

  const totalAprovar = React.useMemo(() => somarValores(visiveis), [visiveis]);

  const selecionadasNaFila = React.useMemo(
    () => visiveis.filter((parcela) => selecionadas.has(parcela.id)),
    [visiveis, selecionadas],
  );
  const totalSelecionado = React.useMemo(
    () => somarValores(selecionadasNaFila),
    [selecionadasNaFila],
  );

  const todasSelecionadas =
    visiveis.length > 0 && selecionadas.size === visiveis.length;
  const algumaSelecionada = selecionadas.size > 0;

  function alternarTodas() {
    setSelecionadas((atual) =>
      atual.size === visiveis.length
        ? new Set()
        : new Set(visiveis.map((parcela) => parcela.id)),
    );
  }

  /**
   * Todo filtro passa por aqui. Duas coisas obrigatórias:
   *
   * 1. Zera a seleção. Seleção sobrevivente escondida pelo filtro viraria
   *    aprovação em lote de dinheiro que ninguém conferiu.
   * 2. Volta para a primeira página, senão a pessoa filtra e cai numa página
   *    vazia, concluindo que não existe pagamento com aquele critério.
   */
  function aoTrocarFiltro(aplicar: () => void) {
    aplicar();
    setSelecionadas(new Set());
    zerarPagina();
  }

  function trocarFiltroConta(valor: string) {
    aoTrocarFiltro(() => setFiltroConta(valor));
  }

  function trocarFiltroCategoria(valor: string) {
    aoTrocarFiltro(() => setFiltroCategoria(valor));
  }

  function alternarUma(id: string) {
    setSelecionadas((atual) => {
      const proxima = new Set(atual);
      if (proxima.has(id)) proxima.delete(id);
      else proxima.add(id);
      return proxima;
    });
  }

  function tirarDaSelecao(id: string) {
    setSelecionadas((atual) => {
      const proxima = new Set(atual);
      proxima.delete(id);
      return proxima;
    });
  }

  /**
   * Copia a mensagem de aprovação (resumo do pagamento + link da tela) para quem
   * clicou colar no WhatsApp de quem aprova.
   *
   * A origem sai de `window.location.origin`, então o link nasce no mesmo
   * domínio em que a pessoa está: quem usa produção manda link de produção.
   *
   * O link não é credencial. Quem abrir precisa de sessão e de permissão de
   * aprovar, igual a quem entra pelo menu: isto aqui é um atalho, não um portão.
   */
  async function copiarMensagem(alvo: ParcelaPendente[]) {
    const texto = mensagemAprovacao(alvo, window.location.origin);
    if (texto === "") return;

    try {
      // Sem HTTPS (ou com a permissão negada) a API não existe. Checar explícito
      // porque `navigator.clipboard?.writeText()` devolveria undefined sem
      // lançar, e o toast diria "copiado" com a área de transferência vazia.
      if (!navigator.clipboard) throw new Error("sem area de transferencia");
      await navigator.clipboard.writeText(texto);
      toast.success(
        alvo.length > 1
          ? `Mensagem de ${alvo.length} pagamentos copiada. Cole no WhatsApp de quem aprova.`
          : "Mensagem copiada. Cole no WhatsApp de quem aprova.",
      );
    } catch {
      toast.error(
        "O navegador não deixou copiar. Verifique a permissão de área de transferência.",
      );
    }
  }

  /** Sai do recorte do link e mostra a fila inteira, sem recarregar a página. */
  function verFilaInteira() {
    setSelecionadas(new Set());
    zerarPagina();
    router.replace(pathname);
  }

  /**
   * "Aprovar todos" do celular, só no recorte do link: marca o recorte inteiro
   * e abre o mesmo modal do lote. A confirmação continua sendo do modal, com o
   * total e a quantidade na frente de quem aprova.
   */
  function aprovarTodasDoLink() {
    setSelecionadas(new Set(visiveis.map((parcela) => parcela.id)));
    setAlvoAprovacao({ tipo: "lote" });
  }

  async function confirmarAprovacao(
    dataProgramada: string | null,
    contaId: string | null,
  ) {
    if (!alvoAprovacao) return;

    if (alvoAprovacao.tipo === "linha") {
      const parcela = alvoAprovacao.parcela;
      const resultado = await aprovarParcela(
        parcela.id,
        dataProgramada,
        contaId,
      );
      if ("erro" in resultado) {
        toast.error(resultado.erro);
        return;
      }
      toast.success("Pagamento aprovado");
      tirarDaSelecao(parcela.id);
    } else {
      const resultado = await aprovarParcelasEmLote(
        selecionadasNaFila.map((parcela) => parcela.id),
        dataProgramada,
        contaId,
      );
      if ("erro" in resultado) {
        toast.error(
          resultado.aprovadas > 0
            ? `${resultado.aprovadas} pagamento(s) aprovado(s), mas parou: ${resultado.erro}`
            : resultado.erro,
        );
        setSelecionadas(new Set());
        setAlvoAprovacao(null);
        router.refresh();
        return;
      }
      toast.success(`${resultado.aprovadas} pagamento(s) aprovado(s)`);
      setSelecionadas(new Set());
    }

    setAlvoAprovacao(null);
    semDerrubarSucesso("aprovacao.detalhe", () => router.refresh());
  }

  async function confirmarRevisao(motivo?: string) {
    if (!alvoRevisao) return;
    const texto = motivo ?? "";

    if (alvoRevisao.tipo === "linha") {
      const parcela = alvoRevisao.parcela;
      const resultado = await revisarParcela(parcela.id, texto);
      if ("erro" in resultado) {
        toast.error(resultado.erro);
        return;
      }
      toast.success("Pagamento enviado para revisão");
      tirarDaSelecao(parcela.id);
    } else {
      const resultado = await revisarParcelasEmLote(
        selecionadasNaFila.map((parcela) => parcela.id),
        texto,
      );
      if ("erro" in resultado) {
        toast.error(
          resultado.revisadas > 0
            ? `${resultado.revisadas} enviado(s) para revisão, mas parou: ${resultado.erro}`
            : resultado.erro,
        );
        setSelecionadas(new Set());
        setAlvoRevisao(null);
        router.refresh();
        return;
      }
      toast.success(`${resultado.revisadas} enviado(s) para revisão`);
      setSelecionadas(new Set());
    }

    setAlvoRevisao(null);
    semDerrubarSucesso("aprovacao.detalhe", () => router.refresh());
  }

  const colunas = React.useMemo<ColumnDef<ParcelaPendente, unknown>[]>(() => {
    const base: ColumnDef<ParcelaPendente, unknown>[] = [];

    // Sem depender de permissão: selecionar não muta nada, e quem só tem 'ver'
    // usa a seleção para copiar a mensagem de aprovação de um lote e mandar para
    // quem aprova. Os botões que mutam continuam cada um com a sua permissão.
    base.push({
      id: "selecao",
      enableSorting: false,
      size: 44,
      meta: { fixa: true, naoTruncar: true },
      header: () => (
        <Checkbox
          checked={todasSelecionadas}
          onCheckedChange={alternarTodas}
          aria-label="Selecionar todos os pagamentos"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={selecionadas.has(row.original.id)}
          onCheckedChange={() => alternarUma(row.original.id)}
          aria-label={`Selecionar ${rotuloParcela(
            row.original.lancamentoNumero,
            row.original.numeroParcela,
            row.original.totalParcelas,
          )}`}
        />
      ),
    });

    base.push(
      {
        accessorKey: "lancamentoNumero",
        header: "Lançamento",
        size: 260,
        meta: { rotulo: "Lançamento", fixa: true, naoTruncar: true },
        // A descrição saiu daqui: virou a coluna "Descrição e categoria", e
        // repetir o mesmo texto duas vezes na linha só ocupa espaço.
        cell: ({ row }) => (
          // justify-center porque flex não herda o text-center da célula: sem
          // isso o número encosta na esquerda e desalinha do cabeçalho.
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {/*
              O número abre a tela inteira do pagamento. É o alvo que a mão
              procura primeiro, e é link de verdade (não linha clicável): abre em
              nova aba com cmd+clique e o navegador mostra o destino na barra de
              status. A linha em si não clica mais, para o checkbox só selecionar.
            */}
            <Link
              href={urlTelaInteira(row.original.id)}
              onClick={(evento) => evento.stopPropagation()}
              className="codigo-doc text-primary hover:underline"
            >
              {rotuloParcela(
                row.original.lancamentoNumero,
                row.original.numeroParcela,
                row.original.totalParcelas,
              )}
            </Link>
            {/*
              Selo da observação, junto do número. Quem aprova varre a fila
              inteira e decide por linha: a observação traz chave PIX, CNPJ e a
              data combinada de pagamento, e sem o selo ela só existe para quem
              abre o detalhe.
            */}
            <SeloObservacoes observacoes={row.original.observacoes} />
            {row.original.semNota ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="cursor-help">
                    <StatusBadge
                      status="pendente_aprovacao"
                      rotulo="Sem nota"
                    />
                  </span>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  A ordem de compra de origem ainda não tem nota fiscal
                  registrada. Não impede aprovar: é aviso para a decisão ser
                  consciente.
                </TooltipContent>
              </Tooltip>
            ) : null}
          </div>
        ),
      },
      {
        id: "origem",
        header: "Origem",
        size: 140,
        enableSorting: false,
        meta: { rotulo: "Origem", ocultaPorPadrao: true, naoTruncar: true },
        cell: ({ row }) =>
          row.original.origem === "oc" && row.original.origemId ? (
            <Link
              href={`/compras/ordens/${row.original.origemId}`}
              onClick={(evento) => evento.stopPropagation()}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <span className="codigo-doc">
                {row.original.origemNumero ?? "OC"}
              </span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </Link>
          ) : (
            // Sem link: só a OC tem tela própria linkável daqui. O rótulo vem do
            // catálogo, então folha, guia e adiantamento aparecem com o nome
            // deles em vez de "Manual".
            <span className="text-muted-foreground">
              {rotuloOrigemLancamento(row.original.origem)}
            </span>
          ),
      },
      {
        accessorKey: "fornecedorNome",
        header: "Fornecedor",
        size: 200,
        meta: { rotulo: "Fornecedor" },
        cell: ({ row }) => (
          <span className="font-medium">{row.original.fornecedorNome}</span>
        ),
      },
      {
        // Descrição e categoria juntas: quem aprova precisa ler o que está sendo
        // pago e em que custo isso cai sem abrir o painel nem ligar duas colunas.
        // Id novo de propósito: a coluna "Descrição" solta nascia escondida, e
        // quem já tinha preferência salva continuaria sem ver a descrição.
        id: "descricaoCategoria",
        accessorKey: "lancamentoDescricao",
        header: "Descrição e categoria",
        size: 280,
        meta: { rotulo: "Descrição e categoria", naoTruncar: true },
        cell: ({ row }) => (
          <CelulaDescricaoCategoria
            descricao={row.original.lancamentoDescricao}
            categoriaNome={row.original.categoriaNome}
          />
        ),
      },
      {
        accessorKey: "categoriaNome",
        header: "Categoria do custo",
        size: 180,
        meta: { rotulo: "Categoria do custo", ocultaPorPadrao: true },
        cell: ({ row }) => <span>{row.original.categoriaNome ?? "-"}</span>,
      },
      {
        id: "centroCusto",
        header: "Centro de custo",
        size: 180,
        enableSorting: false,
        meta: {
          rotulo: "Centro de custo",
          ocultaPorPadrao: true,
          naoTruncar: true,
        },
        cell: ({ row }) => <CelulaCentroCusto parcela={row.original} />,
      },
      {
        accessorKey: "dataCompra",
        header: "Compra / NF",
        size: 130,
        meta: { rotulo: "Data da compra / NF", ocultaPorPadrao: true },
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.dataCompra
              ? formatarData(row.original.dataCompra)
              : "-"}
          </span>
        ),
      },
      {
        accessorKey: "mesCompetencia",
        header: "Mês de referência",
        // O rótulo é mais largo que o conteúdo (mm/aaaa): com 150 o cabeçalho
        // saía cortado em "Mês de referê...".
        size: 176,
        meta: { rotulo: "Mês de referência" },
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.mesCompetencia
              ? formatarMesAno(row.original.mesCompetencia)
              : "-"}
          </span>
        ),
      },
      {
        accessorKey: "dataVencimento",
        header: "Vencimento",
        size: 130,
        meta: { rotulo: "Vencimento" },
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.dataVencimento
              ? formatarData(row.original.dataVencimento)
              : "-"}
          </span>
        ),
      },
      {
        accessorKey: "dataProgramada",
        header: "Data programada",
        size: 160,
        meta: { rotulo: "Data programada", naoTruncar: true },
        cell: ({ row }) =>
          row.original.dataProgramada ? (
            <span className="tabular-nums">
              {formatarData(row.original.dataProgramada)}
            </span>
          ) : (
            <span className="text-legenda text-muted-foreground">
              na aprovação
            </span>
          ),
      },
      {
        // Visível por padrão: é para onde vai o dinheiro, e quem aprova confere
        // a chave junto com o valor (pedido do Tiago, 21/12/2026).
        id: "destino",
        accessorFn: (parcela) => textoDestino(parcela.destino) ?? "",
        header: "Pagar em",
        size: 240,
        meta: { rotulo: "Pagar em (Pix ou conta)" },
        cell: ({ row }) => (
          <DestinoPagamentoTexto
            destino={row.original.destino}
            formaPagamentoNome={row.original.formaPagamentoNome}
          />
        ),
      },
      {
        accessorKey: "formaPagamentoNome",
        header: "Forma de pagamento",
        // Mesmo caso do mês: quem manda na largura aqui é o rótulo.
        size: 184,
        meta: { rotulo: "Forma de pagamento", ocultaPorPadrao: true },
        cell: ({ row }) => (
          <span>{row.original.formaPagamentoNome ?? "-"}</span>
        ),
      },
      {
        // Escondida por padrão: a conta vem do lançamento e é igual para quase
        // toda a fila. Quem confere de onde o dinheiro sai liga no menu "Colunas".
        accessorKey: "contaBancariaNome",
        header: "Conta bancária",
        size: 180,
        meta: { rotulo: "Conta bancária", ocultaPorPadrao: true },
        cell: ({ row }) => <span>{row.original.contaBancariaNome ?? "-"}</span>,
      },
      {
        accessorKey: "anexos",
        header: "Anexos",
        size: 100,
        meta: {
          rotulo: "Anexos",
          ocultaPorPadrao: true,
          alinharDireita: true,
          naoTruncar: true,
        },
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Paperclip
              className="size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            {row.original.anexos}
          </span>
        ),
      },
      {
        id: "status",
        header: "Status",
        size: 150,
        enableSorting: false,
        meta: { rotulo: "Status", ocultaPorPadrao: true, naoTruncar: true },
        cell: () => (
          <StatusBadge status="pendente_aprovacao" rotulo="Na fila" />
        ),
      },
      {
        accessorKey: "valor",
        header: "Valor",
        size: 140,
        meta: { rotulo: "Valor", alinharDireita: true },
        cell: ({ row }) => <MoneyText valor={row.original.valor} />,
      },
    );

    // Sempre existe: o botão de copiar a mensagem de aprovação não muta nada e
    // vale para quem só tem 'ver' (o financeiro monta a mensagem, quem aprova
    // recebe). Aprovar e Revisar seguem cada um atrás da sua permissão.
    base.push({
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      // Quatro ícones: 4 x 32 do botão, 3 x 4 do gap e 24 do padding da célula
      // dão 164px. 168 fecha com folga. Era 240 quando os botões tinham texto
      // ("Aprovar" + "Revisar" passavam de 190px e transbordavam para a
      // esquerda, cobrindo o valor).
      size: 168,
      // Piso na largura, e não só o padrão: `larguras` é preferência salva por
      // usuário e o mínimo geral do DataTable é 60px. Sem isto, quem já tinha
      // arrastado esta coluna para estreita (ou arrastar depois) fica com
      // botão transbordando para a esquerda por cima do Valor, que é o bug que
      // a versão de dois botões com texto já causou em produção.
      // O DataTable respeita minSize no arraste E no saneamento da preferência.
      minSize: 168,
      meta: {
        rotulo: "Ações",
        fixa: true,
        alinharDireita: true,
        naoTruncar: true,
      },
      cell: ({ row }) => (
        <div
          className="flex items-center justify-end gap-1"
          onClick={(evento) => evento.stopPropagation()}
        >
          {/*
            Só o ícone. O `aria-label` carrega o número da parcela porque, sem
            o texto, "Aprovar" repetido 25 vezes é o que um leitor de tela
            anunciaria em toda linha, sem dizer de qual. O `title` é o tooltip
            de quem usa o mouse e não reconhece o ícone: sem um dos dois, um
            botão que autoriza pagamento vira adivinhação.
          */}
          {podeAprovar ? (
            <Button
              type="button"
              size="icon-sm"
              aria-label={`Aprovar ${row.original.lancamentoNumero}`}
              title="Aprovar"
              onClick={() =>
                setAlvoAprovacao({ tipo: "linha", parcela: row.original })
              }
            >
              <Check />
            </Button>
          ) : null}
          {podeRevisar ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={`Revisar ${row.original.lancamentoNumero}`}
              title="Revisar"
              onClick={() =>
                setAlvoRevisao({ tipo: "linha", parcela: row.original })
              }
            >
              <PenLine />
            </Button>
          ) : null}
          {/* Ver vem depois de decidir de propósito: Aprovar e Revisar ficam nas
              posições que a mão já conhece, e trocar a posição de um botão que
              autoriza dinheiro é convite para clique errado. */}
          <Button
            asChild
            type="button"
            variant="outline"
            size="icon-sm"
            title="Visualizar o pagamento em tela inteira"
          >
            <Link
              href={urlTelaInteira(row.original.id)}
              aria-label={`Visualizar ${row.original.lancamentoNumero} em tela inteira`}
            >
              <Eye />
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={`Copiar mensagem de aprovação de ${row.original.lancamentoNumero}`}
            title="Copiar mensagem de aprovação (para colar no WhatsApp)"
            onClick={() => void copiarMensagem([row.original])}
          >
            <ClipboardCopy />
          </Button>
        </div>
      ),
    });

    return base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [podeAprovar, podeRevisar, selecionadas, todasSelecionadas]);

  // As opções saem da própria fila, não do cadastro: filtro que oferece conta
  // ou categoria sem nenhuma parcela só devolve lista vazia.
  const opcoesConta = React.useMemo(() => {
    const porId = new Map<string, string>();
    for (const parcela of parcelas) {
      if (parcela.contaBancariaId) {
        porId.set(
          parcela.contaBancariaId,
          parcela.contaBancariaNome ?? "Conta sem nome",
        );
      }
    }
    return [...porId]
      .map(([valor, rotulo]) => ({ valor, rotulo }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  }, [parcelas]);

  const opcoesCategoria = React.useMemo(
    () => opcoesDeNomes(parcelas.map((parcela) => parcela.categoriaNome)),
    [parcelas],
  );

  const opcoesFornecedor = React.useMemo(
    () => opcoesDeNomes(parcelas.map((parcela) => parcela.fornecedorNome)),
    [parcelas],
  );

  const opcoesForma = React.useMemo(
    () => opcoesDeNomes(parcelas.map((parcela) => parcela.formaPagamentoNome)),
    [parcelas],
  );

  // Um lançamento rateado aparece em vários centros: a opção sai de todos os
  // rateios da fila, não de um centro por parcela.
  const opcoesCentroCusto = React.useMemo(
    () =>
      opcoesDeNomes(
        parcelas.flatMap((parcela) =>
          parcela.rateios.map((rateio) => rateio.nome),
        ),
      ),
    [parcelas],
  );

  // Filtro com uma única opção não filtra nada: fica fora da barra.
  // Conta e categoria seguem visíveis (já eram); o resto nasce escondido, no
  // menu "Filtros", para a barra não virar uma parede de doze campos.
  const filtros: FiltroConfiguravel[] = [
    {
      id: "busca",
      rotulo: "Busca",
      fixo: true,
      // Entra no "Limpar filtros". Passa pelo aoTrocarFiltro como qualquer troca
      // de filtro desta tela: ele zera a seleção e volta para a primeira página,
      // e limpar a busca sem isso deixaria seleção de linha que saiu da vista.
      temValor: filtroBusca.trim() !== "",
      onLimpar: () => aoTrocarFiltro(() => setFiltroBusca("")),
      elemento: (
        <FiltroBusca
          valor={filtroBusca}
          onValorChange={(valor) => aoTrocarFiltro(() => setFiltroBusca(valor))}
          placeholder="Fornecedor, número, valor, data ou mês"
        />
      ),
    },
  ];
  if (opcoesConta.length > 1) {
    filtros.push({
      id: "conta",
      rotulo: "Conta bancária",
      temValor: filtroConta !== "",
      onLimpar: () => trocarFiltroConta(""),
      elemento: (
        <FiltroSelectMulti
          valores={selecaoMulti(filtroConta)}
          onValoresChange={(valores) => trocarFiltroConta(juntarSelecao(valores))}
          opcoes={opcoes("conta", opcoesConta)}
          todosRotulo="Todas as contas"
          className="max-w-56"
        />
      ),
    });
  }
  if (opcoesCategoria.length > 1) {
    filtros.push({
      id: "categoria",
      rotulo: "Categoria do custo",
      temValor: filtroCategoria !== "",
      onLimpar: () => trocarFiltroCategoria(""),
      elemento: (
        <FiltroSelectMulti
          valores={selecaoMulti(filtroCategoria)}
          onValoresChange={(valores) => trocarFiltroCategoria(juntarSelecao(valores))}
          opcoes={opcoes("categoria", opcoesCategoria)}
          todosRotulo="Todas as categorias"
          className="max-w-56"
        />
      ),
    });
  }
  if (opcoesFornecedor.length > 1) {
    filtros.push({
      id: "fornecedor",
      rotulo: "Fornecedor",
      ocultoPorPadrao: true,
      temValor: filtroFornecedor !== "",
      onLimpar: () => aoTrocarFiltro(() => setFiltroFornecedor("")),
      elemento: (
        <FiltroSelectMulti
          valores={selecaoMulti(filtroFornecedor)}
          onValoresChange={(valores) => ((valor) =>
            aoTrocarFiltro(() => setFiltroFornecedor(valor)))(juntarSelecao(valores))}
          opcoes={opcoes("fornecedor", opcoesFornecedor)}
          placeholder="Fornecedor"
          todosRotulo="Todos os fornecedores"
          className="max-w-56"
        />
      ),
    });
  }
  if (opcoesCentroCusto.length > 1) {
    filtros.push({
      id: "centroCusto",
      rotulo: "Centro de custo",
      ocultoPorPadrao: true,
      temValor: filtroCentroCusto !== "",
      onLimpar: () => aoTrocarFiltro(() => setFiltroCentroCusto("")),
      elemento: (
        <FiltroSelectMulti
          valores={selecaoMulti(filtroCentroCusto)}
          onValoresChange={(valores) => ((valor) =>
            aoTrocarFiltro(() => setFiltroCentroCusto(valor)))(juntarSelecao(valores))}
          opcoes={opcoes("centroCusto", opcoesCentroCusto)}
          placeholder="Centro de custo"
          todosRotulo="Todos os centros de custo"
          className="max-w-56"
        />
      ),
    });
  }
  if (opcoesForma.length > 1) {
    filtros.push({
      id: "forma",
      rotulo: "Forma de pagamento",
      ocultoPorPadrao: true,
      temValor: filtroForma !== "",
      onLimpar: () => aoTrocarFiltro(() => setFiltroForma("")),
      elemento: (
        <FiltroSelectMulti
          valores={selecaoMulti(filtroForma)}
          onValoresChange={(valores) => ((valor) => aoTrocarFiltro(() => setFiltroForma(valor)))(juntarSelecao(valores))}
          opcoes={opcoes("forma", opcoesForma)}
          placeholder="Forma de pagamento"
          todosRotulo="Todas as formas"
          className="max-w-56"
        />
      ),
    });
  }
  filtros.push(
    {
      id: "valor",
      rotulo: "Faixa de valor",
      ocultoPorPadrao: true,
      temValor: filtroValorDe !== "" || filtroValorAte !== "",
      onLimpar: () =>
        aoTrocarFiltro(() => {
          setFiltroValorDe("");
          setFiltroValorAte("");
        }),
      elemento: (
        <FiltroValor
          de={filtroValorDe}
          ate={filtroValorAte}
          onValorChange={(de, ate) =>
            aoTrocarFiltro(() => {
              setFiltroValorDe(de);
              setFiltroValorAte(ate);
            })
          }
        />
      ),
    },
    {
      id: "vencimento",
      rotulo: "Período de vencimento",
      ocultoPorPadrao: true,
      temValor: filtroVencDe !== "" || filtroVencAte !== "",
      onLimpar: () =>
        aoTrocarFiltro(() => {
          setFiltroVencDe("");
          setFiltroVencAte("");
        }),
      elemento: (
        <FiltroPeriodo
          de={filtroVencDe}
          ate={filtroVencAte}
          onPeriodoChange={(de, ate) =>
            aoTrocarFiltro(() => {
              setFiltroVencDe(de);
              setFiltroVencAte(ate);
            })
          }
          rotulo="Vencimento"
        />
      ),
    },
    {
      id: "mes",
      rotulo: "Mês de referência",
      ocultoPorPadrao: true,
      temValor: filtroMes !== "",
      onLimpar: () => aoTrocarFiltro(() => setFiltroMes("")),
      elemento: (
        <FiltroMes
          valor={filtroMes}
          onValorChange={(valor) => aoTrocarFiltro(() => setFiltroMes(valor))}
        />
      ),
    },
    {
      id: "nota",
      rotulo: "Nota fiscal",
      ocultoPorPadrao: true,
      temValor: filtroNota !== "",
      onLimpar: () => aoTrocarFiltro(() => setFiltroNota("")),
      elemento: (
        <FiltroSelect
          valor={filtroNota}
          onValorChange={(valor) => aoTrocarFiltro(() => setFiltroNota(valor))}
          opcoes={opcoes("nota", OPCOES_NOTA)}
          placeholder="Nota fiscal"
          todosRotulo="Com e sem nota"
        />
      ),
    },
    {
      id: "origem",
      rotulo: "Origem",
      ocultoPorPadrao: true,
      temValor: filtroOrigem !== "",
      onLimpar: () => aoTrocarFiltro(() => setFiltroOrigem("")),
      elemento: (
        <FiltroSelectMulti
          valores={selecaoMulti(filtroOrigem)}
          onValoresChange={(valores) => ((valor) =>
            aoTrocarFiltro(() => setFiltroOrigem(valor)))(juntarSelecao(valores))}
          opcoes={opcoes("origem", OPCOES_ORIGEM)}
          placeholder="Origem"
          todosRotulo="Todas as origens"
        />
      ),
    },
  );

  /**
   * A parcela do modal quando a aprovação é de uma só, seja pela linha, seja por
   * um lote de uma. Lote com uma selecionada aparece no modal como parcela
   * única, então vencimento e conta atual têm que vir dela.
   */
  const parcelaDaAprovacao =
    alvoAprovacao?.tipo === "linha"
      ? alvoAprovacao.parcela
      : selecionadasNaFila.length === 1
        ? selecionadasNaFila[0]
        : null;

  const quantidadeRevisao =
    alvoRevisao?.tipo === "linha" ? 1 : selecionadasNaFila.length;
  const valorRevisao =
    alvoRevisao?.tipo === "linha"
      ? alvoRevisao.parcela.valor
      : totalSelecionado;

  // Mesmo estado vazio na tabela e nos cards do celular.
  const estadoVazio =
    // Link cobre os outros dois casos: a fila pode estar cheia e o
    // recorte do link vazio, e aí nem "sem filtro" nem "fila vazia"
    // explicam. O aviso acima da tabela já diz o motivo de cada parcela.
    parcelasDoLink.length > 0 ? (
      <EmptyState
        icone={Link2}
        titulo="Os pagamentos deste link já saíram da fila"
        descricao="O link continua válido, mas esses pagamentos não estão mais aguardando aprovação. O aviso acima diz onde cada um foi parar."
        acao={
          <Button type="button" size="sm" onClick={verFilaInteira}>
            Ver a fila inteira
          </Button>
        }
        className="border-none bg-transparent"
      />
    ) : // Fila cheia e nada na tela é filtro, não fila vazia: dizer
    // "nenhum pagamento aguardando aprovação" aqui seria mentira.
    filtrando && parcelas.length > 0 ? (
      <EmptyState
        icone={Filter}
        titulo="Nenhum pagamento com esses filtros"
        descricao="A fila tem pagamentos, mas nenhum bate com os filtros escolhidos. Limpe os filtros para ver tudo."
        className="border-none bg-transparent"
      />
    ) : (
      <EmptyState
        icone={Inbox}
        titulo="Nenhum pagamento aguardando aprovação"
        descricao={descricaoVazia(incompletas)}
        className="border-none bg-transparent"
      />
    );

  return (
    // Um provider para a tela inteira: o Tooltip do projeto é o Radix cru, sem
    // provider embutido, e sem ancestral ele lança no cliente na hora em que a
    // primeira linha com tooltip monta ("Sem nota" ou centro de custo rateado).
    // Com a fila vazia nada disso renderiza, então a falta passa despercebida.
    <TooltipProvider>
      <div className="flex flex-col gap-4">
        {/*
          Computador e celular são telas diferentes, não a mesma encolhida. Antes
          de hidratar (`celular === null`) as duas saem e o CSS escolhe, para o
          celular não piscar a tabela.
        */}
        {celular !== true ? (
          <div
            className={cn(
              "flex flex-col gap-4",
              celular === null && "max-md:hidden",
            )}
          >
            <GradeKpis
              id="financeiro.aprovacao-pagamentos.fila"
              titulo="Fila de aprovação"
            >
              <KPICard
                titulo="Total a aprovar"
                valor={formatarBRL(totalAprovar)}
                detalhe={
                  filtrando
                    ? `${visiveis.length} de ${parcelas.length} pagamento(s) da fila`
                    : `${parcelas.length} pagamento(s) na fila`
                }
              />
              <KPICard
                titulo="Em revisão"
                valor={formatarBRL(emRevisao.valor)}
                detalhe={`${emRevisao.parcelas} devolvido(s) para ajuste`}
              />
              <KPICard
                titulo="Aprovado aguardando data"
                valor={formatarBRL(aguardandoData.valor)}
                detalhe={`${aguardandoData.parcelas} com data autorizada à frente`}
              />
              {/* Este número já vinha do servidor e não aparecia em lugar nenhum.
              É o que segura pagamento fora da fila por um motivo que se
              resolve em um clique: escolher a conta no lançamento. */}
              <KPICard
                titulo="Aguardando conta bancária"
                valor={formatarBRL(aguardandoConta.valor)}
                detalhe={`${aguardandoConta.parcelas} sem conta escolhida no lançamento`}
              />
            </GradeKpis>

            {/*
          Aviso do link de aprovação. Aparece antes da tabela porque explica por
          que a fila está curta: sem ele, quem abre o link vê 1 pagamento e conclui
          que a empresa só tem 1 pagamento para aprovar.
        */}
            {parcelasDoLink.length > 0 ? (
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-border border-l-[3px] border-l-faixa bg-surface px-4 py-2.5">
                <div className="flex flex-col gap-1">
                  <p className="text-detalhe text-foreground">
                    <Link2
                      className="mr-1.5 inline size-3.5"
                      aria-hidden="true"
                    />
                    Você abriu um link de aprovação:{" "}
                    {visiveis.length === 0
                      ? "nenhum destes pagamentos está na fila."
                      : `a fila está mostrando só ${visiveis.length} pagamento(s) deste link.`}
                  </p>
                  {foraDaFila.map((parcela) => (
                    <p
                      key={parcela.id}
                      className="text-legenda text-muted-foreground"
                    >
                      {parcela.numero ? (
                        <span className="codigo-doc">{parcela.numero}</span>
                      ) : (
                        "Um dos pagamentos do link"
                      )}
                      {parcela.naoEncontrada
                        ? ""
                        : ` de ${parcela.fornecedorNome}`}{" "}
                      {explicacaoFora(parcela)}.
                    </p>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={verFilaInteira}
                >
                  Ver a fila inteira
                </Button>
              </div>
            ) : null}

            {algumaSelecionada ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface px-4 py-2.5">
                <p className="text-detalhe text-foreground">
                  {selecionadas.size} selecionado(s)
                  <span className="text-muted-foreground">
                    {" "}
                    · {formatarBRL(totalSelecionado)}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {/* Primeiro da fileira, igual a lancamentos, ordens e à aba
                  "Pagas": imprimir não muta nada e é o que a mão procura antes
                  das ações que mexem no dinheiro.

                  Vale em parcela ainda não paga porque a página do espelho
                  degrada sozinha (src/app/(espelho)/espelho/pagamentos/page.tsx):
                  sem status 'pago' ela intitula o papel de "Parcela", não de
                  "Pagamento", e imprime travessão em "Saiu da conta" e "Pago
                  em". O papel não afirma pagamento que não aconteceu.

                  Os ids vêm de `selecionadasNaFila`, não do Set cru: o Set
                  guarda id que o filtro tirou da tela, e imprimir linha que
                  sumiu da vista é maço com folha que ninguém conferiu. */}
                  <BotaoEspelho
                    rota="/espelho/pagamentos"
                    ids={selecionadasNaFila.map((parcela) => parcela.id)}
                  />
                  {/* Sem permissão: montar a mensagem não muta nada. É o caminho de
                  quem confere e repassa para quem aprova. */}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void copiarMensagem(selecionadasNaFila)}
                  >
                    <ClipboardCopy />
                    Copiar mensagem de aprovação
                  </Button>
                  {podeRevisar ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setAlvoRevisao({ tipo: "lote" })}
                    >
                      <PenLine />
                      Enviar selecionados para revisão
                    </Button>
                  ) : null}
                  {podeAprovar ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setAlvoAprovacao({ tipo: "lote" })}
                    >
                      <CheckCheck />
                      Aprovar selecionados
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <DataTable
              columns={colunas}
              data={visiveis}
              filtros={filtros}
              pageIndex={paginacao.pageIndex}
              pageSize={paginacao.pageSize}
              onPaginationChange={setPaginacao}
              // Sem onRowClick de propósito: clicar na linha não abre nada. A linha
              // inteira clicável fazia o clique no checkbox subir e abrir a
              // conferência junto, então marcar uma parcela para aprovar em lote
              // virava abrir um painel por cima. Quem quer ver o pagamento usa o
              // botão do olho ou o número do lançamento.
              idTabela="financeiro.aprovacao-pagamentos"
              idUsuario={idUsuario}
              cabecalhoFixo
              emptyState={estadoVazio}
            />
          </div>
        ) : null}

        {celular !== false ? (
          <div className={celular === null ? "md:hidden" : undefined}>
            <FilaCelular
              parcelas={visiveis}
              selecionadas={selecionadas}
              onAlternar={alternarUma}
              podeAprovar={podeAprovar}
              podeRevisar={podeRevisar}
              onAprovar={(parcela) =>
                setAlvoAprovacao({ tipo: "linha", parcela })
              }
              onRevisar={(parcela) =>
                setAlvoRevisao({ tipo: "linha", parcela })
              }
              onAprovarSelecionadas={() => setAlvoAprovacao({ tipo: "lote" })}
              onRevisarSelecionadas={() => setAlvoRevisao({ tipo: "lote" })}
              onAprovarTodas={aprovarTodasDoLink}
              link={{
                ativo: parcelasDoLink.length > 0,
                avisos: foraDaFila.map((parcela) => ({
                  id: parcela.id,
                  texto: `${parcela.numero ?? "Um dos pagamentos do link"}${
                    parcela.naoEncontrada ? "" : ` de ${parcela.fornecedorNome}`
                  } ${explicacaoFora(parcela)}.`,
                })),
                onVerFilaInteira: verFilaInteira,
              }}
              busca={{
                valor: filtroBusca,
                onValorChange: (valor) =>
                  aoTrocarFiltro(() => setFiltroBusca(valor)),
              }}
              vazio={estadoVazio}
            />
          </div>
        ) : null}

        <AprovarDialog
          aberto={alvoAprovacao !== null}
          onAbertoChange={(aberto) => {
            if (!aberto) setAlvoAprovacao(null);
          }}
          quantidade={
            alvoAprovacao?.tipo === "linha" ? 1 : selecionadasNaFila.length
          }
          valorTotal={
            alvoAprovacao?.tipo === "linha"
              ? alvoAprovacao.parcela.valor
              : totalSelecionado
          }
          vencimento={parcelaDaAprovacao?.dataVencimento ?? null}
          contas={contas}
          contaAtualId={parcelaDaAprovacao?.contaBancariaId ?? null}
          contaAtualNome={parcelaDaAprovacao?.contaBancariaNome ?? null}
          onConfirmar={confirmarAprovacao}
        />

        <ConfirmDialog
          aberto={alvoRevisao !== null}
          onAbertoChange={(aberto) => {
            if (!aberto) setAlvoRevisao(null);
          }}
          titulo={
            quantidadeRevisao > 1
              ? `Enviar ${quantidadeRevisao} pagamentos para revisão`
              : "Enviar para revisão"
          }
          descricao={`${formatarBRL(valorRevisao)}${
            quantidadeRevisao > 1 ? ` em ${quantidadeRevisao} parcelas` : ""
          }. ${
            quantidadeRevisao > 1 ? "As parcelas saem" : "A parcela sai"
          } da fila e ${
            quantidadeRevisao > 1 ? "voltam" : "volta"
          } para quem lançou ajustar. Nada é cancelado: o lançamento continua valendo e continua na previsão de caixa. O motivo vale para ${
            quantidadeRevisao > 1 ? "todas" : "a parcela"
          } (ex.: valor divergente da NF, falta anexo, centro de custo errado).`}
          textoConfirmar="Enviar para revisão"
          exigeMotivo
          onConfirmar={confirmarRevisao}
        />
      </div>
    </TooltipProvider>
  );
}
