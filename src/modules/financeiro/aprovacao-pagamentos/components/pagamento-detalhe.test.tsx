import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { limparEstadosTabelaParaTeste } from "@/components/canonicos/data-table";
import { PagamentoDetalheView } from "@/modules/financeiro/aprovacao-pagamentos/components/pagamento-detalhe";
import type {
  LancamentoDetalhe,
  ParcelaLancamento,
} from "@/modules/financeiro/lancamentos/queries";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/financeiro/aprovacao-pagamentos/1",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/modules/financeiro/aprovacao-pagamentos/actions", () => ({
  aprovarParcela: vi.fn(),
  revisarParcela: vi.fn(),
}));

// A seção de anexos busca por Server Action ao remover/enviar; aqui é read-only,
// mas o módulo é importado no render.
vi.mock("@/modules/_shared/anexos/actions", () => ({
  listarAnexos: vi.fn(async () => []),
  removerAnexo: vi.fn(),
  registrarAnexo: vi.fn(),
}));

// As tabelas de parcelas e de itens da OC são DataTable com `idTabela`, que lê e
// grava a preferência do usuário por Server Action.
vi.mock("@/modules/_shared/preferencias-tabela/actions", () => ({
  buscarPreferenciaTabela: vi.fn(async () => null),
  salvarPreferenciaTabela: vi.fn(async () => undefined),
  limparPreferenciaTabela: vi.fn(async () => undefined),
}));

afterEach(() => {
  cleanup();
  limparEstadosTabelaParaTeste();
});

const ID_PARCELA = "11111111-1111-4111-8111-111111111111";
const ID_OUTRA = "22222222-2222-4222-8222-222222222222";

function parcela(troca: Partial<ParcelaLancamento> = {}): ParcelaLancamento {
  return {
    id: ID_PARCELA,
    numeroParcela: 2,
    valor: 7204.66,
    desconto: 0,
    juros: 0,
    outrasDespesas: 0,
    valorLiquido: 7204.66,
    dataVencimento: "2026-08-15",
    status: "pendente",
    dataProgramada: null,
    dataProgramadaOrigem: null,
    contaBancariaId: "55555555-5555-4555-8555-555555555555",
    contaBancariaNome: "Bradesco 1234",
    dataPagamento: null,
    // Sem bloco de forma: este lançamento não declara formas (o campo
    // `formaPagamentoId` dele é null), e é assim que a base guarda os 880
    // lançamentos antigos. Fixture com bloco aqui seria um registro incoerente
    // com o cabeçalho.
    lancamentoFormaId: null,
    ...troca,
  };
}

function lancamento(troca: Partial<LancamentoDetalhe> = {}): LancamentoDetalhe {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    numero: "LAN-2026-1362",
    numeroDocumento: null,
    dadosPagamento: null,
    tipo: "a_pagar",
    origem: "manual",
    origemId: null,
    fornecedorId: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    fornecedorNome: "GUERRA IMPLEMENTOS RODOVIARIOS S.A",
    colaboradorId: null,
    colaboradorNome: null,
    // Lançamento a pagar: quem está do outro lado é o fornecedor, e o banco
    // guarda cliente e conta de destino apenas no a receber. Fixture com cliente
    // aqui seria um registro que a fn_salvar_lancamento não produz.
    clienteId: null,
    clienteNome: null,
    contaBancariaId: null,
    contaBancariaNome: null,
    categoriaId: null,
    categoriaNome: "Aquisição de Equipamento",
    descricao: "1 SR LS BASCULHANTE D 2E 9351",
    valor: 410665.62,
    // Sem retencao: lancamento a pagar de fornecedor nao sofre retencao na
    // fonte por parte da EMT. `valorBruto` null e o que a base guarda em 6.463
    // dos 6.467 lancamentos.
    valorBruto: null,
    retencaoIss: 0,
    retencaoPis: 0,
    retencaoCofins: 0,
    retencaoCsll: 0,
    retencaoIr: 0,
    retencaoInss: 0,
    retencaoOutras: 0,
    status: "a_pagar",
    mesCompetencia: "2026-04-01",
    dataCompra: "2026-04-07",
    criadoEm: "2026-08-11T14:52:00Z",
    dataVencimento: "2026-08-15",
    observacoes: null,
    eDivida: false,
    parcelas: [parcela(), parcela({ id: ID_OUTRA, numeroParcela: 3 })],
    formas: [],
    rateios: [
      {
        id: "rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr",
        centroCustoId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        centroCustoNome: "Escritório Central",
        centroCustoCodigo: "001",
        valor: 410665.62,
      },
    ],
    condicaoPagamentoId: null,
    condicaoPagamentoDescricao: null,
    formaPagamentoId: null,
    formaPagamentoNome: "Boleto",
    formaPagamentoTipo: null,
    origemNumero: null,
    notaRegistrada: true,
    ...troca,
  };
}

const PADRAO = {
  anexos: [],
  trilha: [],
  itensOrigem: [],
  contas: [
    {
      id: "55555555-5555-4555-8555-555555555555",
      nome: "Bradesco 1234",
      banco: "outro" as const,
      saldoAtual: 0,
    },
  ],
  podeAprovar: true,
  podeRevisar: true,
  podeEditarLancamento: true,
  semNota: false,
  destino: null,
};

describe("PagamentoDetalheView mostra o pagamento inteiro", () => {
  it("traz fornecedor, valor da parcela e descrição", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
      />,
    );

    // Duas vezes de propósito: subtítulo do cabeçalho e a linha da seção
    // Lançamento. Quem confere vê de quem é o pagamento sem rolar.
    expect(
      screen.getAllByText("GUERRA IMPLEMENTOS RODOVIARIOS S.A"),
    ).toHaveLength(2);
    expect(
      screen.getByText("1 SR LS BASCULHANTE D 2E 9351"),
    ).toBeInTheDocument();
    // Pela parte numérica: o `getByText` normaliza o espaço não separável que o
    // formatarBRL põe depois do "R$", e comparar com a string crua nunca casa.
    expect(screen.getAllByText(/7\.204,66/).length).toBeGreaterThan(0);
  });

  it("mostra a chave Pix e a conta para onde vai o dinheiro", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
        destino={{
          pix: "11.222.333/0001-44",
          conta: "Itaú · Ag 1 · CC 2",
          origem: "cadastro",
        }}
      />,
    );

    expect(screen.getByText("Pagar em")).toBeInTheDocument();
    expect(
      screen.getByText("Pix 11.222.333/0001-44 · Itaú · Ag 1 · CC 2"),
    ).toBeInTheDocument();
  });

  it("avisa quando não há Pix nem conta informados", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento({ formaPagamentoNome: "PIX" })}
        parcela={parcela()}
        {...PADRAO}
      />,
    );

    expect(
      screen.getByText("Pix/conta não informados no cadastro"),
    ).toBeInTheDocument();
  });

  it("boleto sem dado bancário não acusa falta de Pix", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
      />,
    );

    expect(
      screen.queryByText("Pix/conta não informados no cadastro"),
    ).not.toBeInTheDocument();
  });

  it("marca qual das parcelas é a desta tela", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
      />,
    );

    // Num lançamento de 57 parcelas, a tabela sem marca faz a pessoa perder de
    // vista o que ela está aprovando.
    expect(screen.getByText("esta")).toBeInTheDocument();
  });

  it("centraliza o cabeçalho das tabelas de leitura, igual ao DataTable", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
      />,
    );

    // Quando estas tabelas eram à mão, a régua do cabeçalho era repetida aqui e
    // "Valor" nasceu à direita. Agora são o DataTable, e a prova continua: o
    // valor da célula segue à direita, o rótulo não. O nome acessível do
    // cabeçalho ganhou a alça "Largura da coluna X", daí o `^` no lugar do
    // nome exato; exigir a alça logo depois do rótulo impede "Valor" de casar
    // com outro cabeçalho que só comece por ele.
    for (const rotulo of ["#", "Vencimento", "Status", "Valor"]) {
      const cabecalho = screen.getByRole("columnheader", {
        name: new RegExp(`^${rotulo}\\s?Largura da coluna`),
      });
      expect(cabecalho).toHaveClass("text-center");
      expect(cabecalho).not.toHaveClass("text-right");
    }
  });

  it("mostra o rateio por centro de custo", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
      />,
    );

    expect(screen.getByText("001 - Escritório Central")).toBeInTheDocument();
  });
});

describe("PagamentoDetalheView e a decisão de aprovar", () => {
  it("oferece aprovar e revisar quando a parcela está na fila", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
      />,
    );

    expect(
      screen.getByRole("button", { name: /Aprovar pagamento/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Enviar para revisão/i }),
    ).toBeInTheDocument();
  });

  it("explica em vez de esconder quando a parcela já foi aprovada", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento({ status: "aprovado" })}
        parcela={parcela({ status: "aprovado" })}
        {...PADRAO}
      />,
    );

    // Chega-se aqui por link do WhatsApp dias depois. Tela sem botão e sem
    // explicação faz quem abriu achar que perdeu o acesso.
    expect(screen.getByText(/já está aprovada/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Aprovar pagamento/i }),
    ).not.toBeInTheDocument();
  });

  it("explica quando falta a conta bancária no lançamento", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela({ contaBancariaId: null, contaBancariaNome: null })}
        {...PADRAO}
      />,
    );

    // Pela frase da explicação, não pelo termo solto: "conta bancária" também é
    // o rótulo do campo na seção Pagamento, e casar com ele não provaria nada.
    expect(
      screen.getByText(/Falta escolher a conta bancária no lançamento/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Aprovar pagamento/i }),
    ).not.toBeInTheDocument();
  });

  it("quem só tem ver não recebe botão de aprovar, e a tela diz isso", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
        podeAprovar={false}
        podeRevisar={false}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /Aprovar pagamento/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/não tem permissão para aprovar/i),
    ).toBeInTheDocument();
  });

  it("oferece o espelho também em parcela que ainda não foi paga", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
      />,
    );

    // Este teste já afirmou o contrário. Mudou por decisão do dono: a aba de
    // aprovação imprime o espelho igual à de lançamentos, nos dois lugares
    // (listagem e detalhe), em qualquer status.
    //
    // Continua não gerando papel mentiroso, e a garantia não mora mais aqui:
    // src/app/(espelho)/espelho/pagamentos/page.tsx degrada sozinha quando a
    // parcela não tem status 'pago' — o documento sai intitulado "Parcela", e
    // "Saiu da conta" e "Pago em" saem como travessão. Precisa ser lá porque o
    // link do espelho é colável, e guarda que só existe no botão não é guarda.
    expect(
      screen.getByRole("button", { name: /Imprimir espelho/i }),
    ).toBeInTheDocument();
  });

  it("oferece o espelho quando a parcela está paga", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento({ status: "pago" })}
        parcela={parcela({ status: "pago", dataPagamento: "2026-08-15" })}
        {...PADRAO}
      />,
    );

    expect(
      screen.getByRole("button", { name: /Imprimir espelho/i }),
    ).toBeInTheDocument();
  });

  it("avisa da nota fiscal sem impedir a aprovação", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento({ origem: "oc", notaRegistrada: false })}
        parcela={parcela()}
        {...PADRAO}
        semNota
      />,
    );

    expect(screen.getByText(/não tem nota fiscal/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Aprovar pagamento/i }),
    ).toBeInTheDocument();
  });
});

describe("PagamentoDetalheView de dinheiro e cartão", () => {
  it("volta para a aba de dinheiro e cartão, não para a fila", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento({ status: "pago" })}
        parcela={parcela({ status: "pago", dataPagamento: "2026-08-15" })}
        {...PADRAO}
        pagamentoDireto
      />,
    );

    expect(
      screen.getByRole("link", { name: "Voltar para dinheiro e cartão" }),
    ).toHaveAttribute("href", "/financeiro/aprovacao-pagamentos?aba=diretos");
    expect(
      screen.getByRole("button", { name: "Ver dinheiro e cartão" }),
    ).toBeInTheDocument();
  });

  it("não oferece aprovar nem mensagem de aprovação, mas oferece o espelho", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
        pagamentoDireto
      />,
    );

    expect(
      screen.queryByRole("button", { name: /Aprovar pagamento/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Copiar mensagem de aprovação/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/não passam pela aprovação/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Imprimir espelho/i }),
    ).toBeInTheDocument();
  });
});

describe("PagamentoDetalheView no celular", () => {
  it("o card da decisão traz o vencimento, que no celular fica fora das Datas recolhidas", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
      />,
    );
    expect(screen.getByText("Vence em 15/08/2026")).toBeInTheDocument();
  });

  it("recolhe o que não decide o pagamento atrás de um botão que abre e fecha", () => {
    render(
      <PagamentoDetalheView
        lancamento={lancamento()}
        parcela={parcela()}
        {...PADRAO}
      />,
    );
    const botao = screen.getByRole("button", {
      name: /Ver datas, parcelas, rateio e histórico/,
    });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    // Recolhido só no celular: a classe é `max-lg:`, o computador vê tudo.
    expect(
      screen.getByRole("heading", { name: "Datas" }).closest("div"),
    ).toHaveClass("max-lg:hidden");

    fireEvent.click(botao);
    expect(
      screen.getByRole("button", { name: "Esconder detalhes" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("heading", { name: "Datas" }).closest("div"),
    ).not.toHaveClass("max-lg:hidden");
  });
});
