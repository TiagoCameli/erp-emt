import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DadosPagamentoEditor } from "./dados-pagamento-editor";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}));

const definirDadosPagamento = vi.fn();
vi.mock("@/modules/financeiro/lancamentos/actions", () => ({
  definirDadosPagamento: (...args: unknown[]) => definirDadosPagamento(...args),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("DadosPagamentoEditor", () => {
  it("salva o texto digitado e atualiza a tela", async () => {
    definirDadosPagamento.mockResolvedValue({ ok: true });
    render(
      <DadosPagamentoEditor
        lancamentoId={ID}
        valorAtual={null}
        podeEditar
        temParcelaAprovada={false}
      />,
    );

    const botao = screen.getByRole("button", {
      name: "Salvar dados para pagamento",
    });
    // Sem mudança não há o que salvar.
    expect(botao).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Dados para pagamento"), {
      target: { value: "Pix 68 99939-1370" },
    });
    fireEvent.click(botao);

    await waitFor(() =>
      expect(definirDadosPagamento).toHaveBeenCalledWith(ID, "Pix 68 99939-1370"),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("trava com parcela aprovada e explica por quê", () => {
    render(
      <DadosPagamentoEditor
        lancamentoId={ID}
        valorAtual="Pix antigo"
        podeEditar
        temParcelaAprovada
      />,
    );

    expect(screen.getByLabelText("Dados para pagamento")).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Salvar dados para pagamento" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/envie\s+para revisão antes/i)).toBeInTheDocument();
  });

  it("sem permissão só mostra o valor", () => {
    render(
      <DadosPagamentoEditor
        lancamentoId={ID}
        valorAtual="Pix X"
        podeEditar={false}
        temParcelaAprovada={false}
      />,
    );

    expect(screen.getByLabelText("Dados para pagamento")).toHaveValue("Pix X");
    expect(screen.getByLabelText("Dados para pagamento")).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Salvar dados para pagamento" }),
    ).not.toBeInTheDocument();
  });
});
