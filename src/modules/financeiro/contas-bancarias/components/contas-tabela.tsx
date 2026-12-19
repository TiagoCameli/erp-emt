"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Filter,
  Landmark,
  Pencil,
  ReceiptText,
} from "lucide-react";

import {
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroSelect,
  FiltroSelectMulti,
  FiltroValor,
  MoneyText,
  StatusBadge,
  type FiltroConfiguravel,
} from "@/components/canonicos";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { formatarBRL, formatarData } from "@/lib/formatadores";
import {
  dentroDaFaixaValor,
  usePaginacaoCliente,
} from "@/modules/_shared/filtros-cliente";
import { filtrarFacetado, juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { ROTULO_BANCO } from "@/modules/financeiro/_shared/formato";
import type { SaldoDaAplicacao } from "@/modules/financeiro/contas-bancarias/aplicacoes-da-subconta";
import type { ContaLista } from "@/modules/financeiro/contas-bancarias/queries";
import { ROTULO_TIPO_CONTA } from "@/modules/financeiro/contas-bancarias/schemas";
import { AplicacoesDaSubcontaExpandida } from "./aplicacoes-da-subconta-expandida";
import { ContasFormDrawer } from "./contas-form-drawer";
import { SaldoInicialSubcontaDrawer } from "./saldo-inicial-subconta-drawer";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";

const OPCOES_STATUS = [
  { valor: "ativos", rotulo: "Ativas" },
  { valor: "inativos", rotulo: "Inativas" },
];

/**
 * O que o corte deixou de fora, para o `title` da data. Sem esta frase a pessoa
 * vê "desde 31/12/2025" e não tem como saber se isso escondeu R$ 10 ou R$ 4
 * milhões — e nesta base a resposta real é R$ 4,29 milhões numa conta só.
 */
function rotuloForaDoSaldo(conta: ContaLista): string {
  const desde = formatarData(conta.saldoInicialData);
  const fora = conta.movimentoAnteriorAoCorte;
  if (!fora) {
    return `O saldo parte do extrato de ${desde} e soma só o movimento posterior. Nenhum pagamento anterior a essa data está registrado.`;
  }
  return (
    `O saldo parte do extrato de ${desde} e soma só o movimento posterior. ` +
    `Fora do saldo: ${fora.parcelas} pagamento(s) anteriores, ` +
    `${formatarBRL(fora.recebido)} recebidos e ${formatarBRL(fora.pago)} pagos ` +
    `(já representados pelo saldo de abertura).`
  );
}

/** Texto "Ag. 0001 / Conta 12345-6" com o que existir, senão um traço. */
function agenciaConta(conta: ContaLista): React.ReactNode {
  const partes = [
    conta.agencia ? `Ag. ${conta.agencia}` : null,
    conta.conta ? `C/C ${conta.conta}` : null,
  ].filter(Boolean);
  if (partes.length === 0) {
    return <span className="text-muted-foreground">-</span>;
  }
  return <span className="codigo-doc">{partes.join(" • ")}</span>;
}

// O nome da conta é texto livre e comprido ("Banco do Brasil 1197-5 Amapá"):
// com a largura padrão de 150px ele saía cortado enquanto sobrava espaço à
// direita da tabela. As larguras abaixo dão o espaço ao nome e deixam as
// colunas curtas (tipo, situação) do tamanho do que mostram.
const colunas: ColumnDef<ContaLista, unknown>[] = [
  {
    accessorKey: "nome",
    header: "Nome",
    size: 300,
    cell: ({ row }) =>
      // A subconta de investimentos vem logo abaixo da conta, recuada: é o
      // dinheiro aplicado DAQUELA conta, e ler as duas juntas é ler o saldo real.
      row.original.contaPaiId ? (
        <span className="pl-4 text-muted-foreground">↳ {row.original.nome}</span>
      ) : (
        <span className="font-medium">{row.original.nome}</span>
      ),
  },
  {
    accessorKey: "banco",
    header: "Banco",
    size: 180,
    cell: ({ row }) => ROTULO_BANCO[row.original.banco],
  },
  {
    id: "agenciaConta",
    header: "Agência / Conta",
    size: 220,
    cell: ({ row }) => agenciaConta(row.original),
  },
  {
    accessorKey: "tipo",
    header: "Tipo",
    size: 150,
    cell: ({ row }) => ROTULO_TIPO_CONTA[row.original.tipo],
  },
  {
    accessorKey: "saldoAtual",
    header: "Saldo atual",
    size: 190,
    meta: { alinharDireita: true },
    cell: ({ row }) => (
      <div className="flex flex-col items-end gap-0.5">
        {/* Sem permissão, TRAVESSÃO e não R$ 0,00. A CAIXINHA DE DINHEIRO tem
            saldo zero de verdade, então zero aqui significaria "conta vazia" e
            esconderia milhões atrás de um número que parece certo. O `title`
            explica, porque travessão sem explicação parece defeito da tela. */}
        {row.original.podeVerSaldo ? (
          <MoneyText
            valor={row.original.saldoAtual}
            className="font-semibold text-foreground"
          />
        ) : (
          <span
            className="text-muted-foreground"
            title="Você não tem permissão de ver o saldo desta conta. Quem libera é a Administração, na aba Usuários."
          >
            —
          </span>
        )}
        {/* A data de corte MOSTRA A CARA. Um saldo que ignora movimento antigo
            sem dizer que ignora é o mesmo defeito que ele veio consertar: o
            saldo inicial já era um plug justamente por não ter data.
            Sem permissão de saldo ela não aparece: sozinha, "desde 21/08" não
            informa nada e o `title` dela fala de valores. */}
        {row.original.saldoInicialData && row.original.podeVerSaldo ? (
          <span
            className="text-legenda text-muted-foreground"
            title={rotuloForaDoSaldo(row.original)}
          >
            desde {formatarData(row.original.saldoInicialData)}
          </span>
        ) : null}
      </div>
    ),
  },
  {
    accessorKey: "ativo",
    header: "Ativa",
    size: 110,
    meta: { naoTruncar: true },
    cell: ({ row }) =>
      row.original.ativo ? (
        <StatusBadge status="aprovado" rotulo="Ativa" />
      ) : (
        <StatusBadge status="rascunho" rotulo="Inativa" />
      ),
  },
];

export interface ContasTabelaProps {
  contas: ContaLista[];
  /** Saldo de cada aplicação, para expandir a subconta de investimentos. */
  aplicacoes: SaldoDaAplicacao[];
  podeEditar: boolean;
}

/**
 * Listagem de contas bancárias. Clicar numa linha abre o EXTRATO da conta, com
 * todo o dinheiro que entrou e saiu dela.
 *
 * Até 26/08/2026 o clique abria o formulário de edição. A troca é intencional: a
 * pergunta que a linha provoca é "de onde vem esse saldo", não "quero corrigir o
 * cadastro" — o saldo é o que se confere contra o extrato do banco, e cadastro de
 * conta se mexe uma vez por ano. A edição não sumiu: está no menu "..." da linha
 * e no cabeçalho do próprio extrato.
 */
export function ContasTabela({ contas, aplicacoes, podeEditar }: ContasTabelaProps) {
  const router = useRouter();
  const [selecionadaId, setSelecionadaId] = React.useState<string | null>(null);
  const [aberto, setAberto] = React.useState(false);
  const [subcontaAberta, setSubcontaAberta] = React.useState<ContaLista | null>(null);
  const { paginacao, setPaginacao, zerarPagina } = usePaginacaoCliente();
  const [busca, setBusca] = useFiltroSessao("busca", "");
  const [status, setStatus] = React.useState("ativos");
  const [banco, setBanco] = useFiltroSessao("banco", "");
  const [tipo, setTipo] = useFiltroSessao("tipo", "");
  const [saldoDe, setSaldoDe] = useFiltroSessao("saldoDe", "");
  const [saldoAte, setSaldoAte] = useFiltroSessao("saldoAte", "");

  // Deriva da prop pra refletir edições depois do revalidatePath.
  const contaSelecionada =
    contas.find((conta) => conta.id === selecionadaId) ?? null;

  // Trocar filtro volta para a primeira página: filtrar e cair numa página
  // vazia faz a pessoa concluir que não existe conta com aquele critério.
  function mudarBusca(valor: string) {
    setBusca(valor);
    zerarPagina();
  }
  function mudarStatus(valor: string) {
    setStatus(valor === "" ? "todos" : valor);
    zerarPagina();
  }
  function mudarBanco(valor: string) {
    setBanco(valor);
    zerarPagina();
  }
  function mudarTipo(valor: string) {
    setTipo(valor);
    zerarPagina();
  }
  function mudarSaldo(de: string, ate: string) {
    setSaldoDe(de);
    setSaldoAte(ate);
    zerarPagina();
  }

  // As opções saem das contas que existem, não da lista completa de bancos:
  // oferecer Sicredi sem nenhuma conta Sicredi só devolve tabela vazia.
  const opcoesBanco = React.useMemo(() => {
    const presentes = new Set(contas.map((conta) => conta.banco));
    return [...presentes]
      .map((valor) => ({ valor, rotulo: ROTULO_BANCO[valor] }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  }, [contas]);

  const opcoesTipo = React.useMemo(() => {
    const presentes = new Set(contas.map((conta) => conta.tipo));
    return [...presentes]
      .map((valor) => ({ valor, rotulo: ROTULO_TIPO_CONTA[valor] }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  }, [contas]);

  // Facetado: status, banco e tipo só oferecem o que existe nas contas
  // filtradas pelos outros (ver `_shared/filtros-facetados`). Busca e saldo
  // entram livres.
  const { linhas: dados, opcoes } = React.useMemo(() => {
    return filtrarFacetado(
      contas,
      {
        status: {
          selecionados: status === "ativos" || status === "inativos" ? [status] : [],
          chave: (conta) => (conta.ativo ? "ativos" : "inativos"),
        },
        banco: { selecionados: selecaoMulti(banco), chave: (conta) => conta.banco },
        tipo: { selecionados: selecaoMulti(tipo), chave: (conta) => conta.tipo },
      },
      [
        (conta) => {
          // Faixa de saldo: conta sem permissão fica de fora quando existe
          // alguma ponta preenchida, e entra quando não existe. É a mesma regra
          // de `dentroDoPeriodo` para registro sem data: dizer que um saldo
          // desconhecido cabe na faixa pedida seria mentira, e pior: filtrar
          // "de 1 milhão" e ver quais contas escondidas sobram DIRIA o saldo delas.
          const temFaixa = saldoDe.trim() !== "" || saldoAte.trim() !== "";
          if (temFaixa && !conta.podeVerSaldo) return false;
          return (
            conta.saldoAtual === null ||
            dentroDaFaixaValor(conta.saldoAtual, saldoDe, saldoAte)
          );
        },
        // Busca universal (src/lib/busca.ts): nome, banco, agência e conta (quem
        // procura "1234" está com o extrato na mão). O saldo só entra para quem
        // pode vê-lo: achar a conta pelo valor diria o saldo escondido.
        (conta) =>
          casaBusca(
            textoPesquisavel(
              conta.nome,
              ROTULO_BANCO[conta.banco],
              conta.agencia,
              conta.conta,
              ROTULO_TIPO_CONTA[conta.tipo],
              conta.podeVerSaldo && { valor: conta.saldoAtual },
            ),
            busca,
          ),
      ],
    );
  }, [contas, busca, status, banco, tipo, saldoDe, saldoAte]);

  function abrirEdicao(conta: ContaLista) {
    // A subconta é mantida pelo banco (nome, banco, agência e ativo seguem a
    // conta-mãe). O que se edita nela é o saldo inicial, dividido por aplicação
    // (pedido do Tiago em 07/10/2026); sem ver o saldo, vai para o extrato.
    if (conta.tipo === "investimento") {
      if (podeEditar && conta.podeVerSaldo) setSubcontaAberta(conta);
      else abrirExtrato(conta);
      return;
    }
    if (!podeEditar) return;
    setSelecionadaId(conta.id);
    setAberto(true);
  }

  function abrirExtrato(conta: ContaLista) {
    router.push(`/financeiro/contas-bancarias/${conta.id}`);
  }

  // Filtros declarados aqui (e não numa FilterBar solta) para entrarem no menu
  // "Filtros" da tabela, junto com a personalização de colunas. Busca e status
  // seguem visíveis; banco, tipo e saldo nascem escondidos.
  const filtros: FiltroConfiguravel[] = [
    {
      id: "busca",
      rotulo: "Busca",
      fixo: true,
      // Entra no "Limpar filtros": sem isto o botão limpa os seletores e
      // deixa o texto da busca filtrando a lista.
      temValor: busca !== "",
      onLimpar: () => mudarBusca(""),
      elemento: (
        <FiltroBusca
          valor={busca}
          onValorChange={mudarBusca}
          placeholder="Nome, banco, agência ou conta"
        />
      ),
    },
    {
      id: "status",
      rotulo: "Status",
      temValor: status !== "todos",
      onLimpar: () => mudarStatus(""),
      elemento: (
        <FiltroSelect
          valor={status === "todos" ? "" : status}
          onValorChange={mudarStatus}
          opcoes={opcoes("status", OPCOES_STATUS)}
          placeholder="Status"
          todosRotulo="Todas"
        />
      ),
    },
    {
      id: "banco",
      rotulo: "Banco",
      ocultoPorPadrao: true,
      temValor: banco !== "",
      onLimpar: () => mudarBanco(""),
      elemento: (
        <FiltroSelectMulti
          valores={selecaoMulti(banco)}
          onValoresChange={(valores) => mudarBanco(juntarSelecao(valores))}
          opcoes={opcoes("banco", opcoesBanco)}
          placeholder="Banco"
          todosRotulo="Todos os bancos"
        />
      ),
    },
    {
      id: "tipo",
      rotulo: "Tipo de conta",
      ocultoPorPadrao: true,
      temValor: tipo !== "",
      onLimpar: () => mudarTipo(""),
      elemento: (
        <FiltroSelectMulti
          valores={selecaoMulti(tipo)}
          onValoresChange={(valores) => mudarTipo(juntarSelecao(valores))}
          opcoes={opcoes("tipo", opcoesTipo)}
          placeholder="Tipo de conta"
          todosRotulo="Todos os tipos"
        />
      ),
    },
    {
      id: "saldo",
      rotulo: "Faixa de saldo",
      ocultoPorPadrao: true,
      temValor: saldoDe !== "" || saldoAte !== "",
      onLimpar: () => mudarSaldo("", ""),
      elemento: (
        <FiltroValor
          de={saldoDe}
          ate={saldoAte}
          onValorChange={mudarSaldo}
          rotulo="Saldo"
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-2">
      <DataTable
        idTabela="financeiro.contas-bancarias"
        columns={colunas}
        data={dados}
        filtros={filtros}
        pageIndex={paginacao.pageIndex}
        pageSize={paginacao.pageSize}
        onPaginationChange={setPaginacao}
        onRowClick={abrirExtrato}
        // Só a subconta de investimentos expande, e só para quem vê o saldo
        // dela: o detalhe são os investimentos e quanto tem em cada um.
        linhaExpandida={(conta) => (
          <AplicacoesDaSubcontaExpandida subconta={conta} aplicacoes={aplicacoes} />
        )}
        podeExpandir={(conta) => conta.tipo === "investimento" && conta.podeVerSaldo}
        idDaLinha={(conta) => conta.id}
        // A edição ficou aqui quando a linha passou a abrir o extrato. "Abrir
        // extrato" também aparece no menu, e é de propósito: o menu é o lugar em
        // que quem não sabe que a linha clica descobre que dá.
        acoesLinha={(conta) => (
          <>
            <DropdownMenuItem onSelect={() => abrirExtrato(conta)}>
              <ReceiptText />
              Abrir extrato
            </DropdownMenuItem>
            {podeEditar ? (
              <DropdownMenuItem onSelect={() => abrirEdicao(conta)}>
                <Pencil />
                {conta.tipo === "investimento" ? "Editar saldo inicial" : "Editar conta"}
              </DropdownMenuItem>
            ) : null}
          </>
        )}
        emptyState={
          // Existe conta cadastrada e nada na tela é filtro (a tela já abre
          // filtrada em "Ativas"), não cadastro vazio.
          contas.length > 0 ? (
            <EmptyState
              icone={Filter}
              titulo="Nenhuma conta com esses filtros"
              descricao="Existem contas cadastradas, mas nenhuma bate com os filtros escolhidos."
              className="border-none bg-transparent"
            />
          ) : (
            <EmptyState
              icone={Landmark}
              titulo="Nenhuma conta bancária cadastrada"
              descricao="Cadastre a primeira conta para registrar pagamentos e conciliar extratos"
              className="border-none bg-transparent"
            />
          )
        }
      />

      <ContasFormDrawer
        key={contaSelecionada?.id ?? "nenhuma"}
        aberto={aberto}
        onAbertoChange={setAberto}
        conta={contaSelecionada}
      />

      {subcontaAberta ? (
        <SaldoInicialSubcontaDrawer
          key={subcontaAberta.id}
          aberto
          onAbertoChange={(valor) => {
            if (!valor) setSubcontaAberta(null);
          }}
          subconta={subcontaAberta}
        />
      ) : null}
    </div>
  );
}
