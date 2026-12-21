import { describe, expect, it } from "vitest";

import {
  descreverConta,
  destinoDoPagamento,
  pixDaObservacao,
  textoDestino,
  type DadosBancarios,
} from "./destino-pagamento";

const vazio: DadosBancarios = {
  chavePix: null,
  banco: null,
  agencia: null,
  conta: null,
  tipoConta: null,
};

describe("descreverConta", () => {
  it("monta banco, agência e conta corrente", () => {
    expect(
      descreverConta({
        ...vazio,
        banco: "Banco do Brasil",
        agencia: "1234-5",
        conta: "67890-1",
        tipoConta: "corrente",
      }),
    ).toBe("Banco do Brasil · Ag 1234-5 · CC 67890-1");
  });

  it("sem número de conta não descreve destino", () => {
    expect(
      descreverConta({ ...vazio, banco: "Sicredi", agencia: "0101" }),
    ).toBeNull();
  });

  it("poupança e tipo ausente", () => {
    expect(
      descreverConta({ ...vazio, conta: "1", tipoConta: "poupanca" }),
    ).toBe("Poupança 1");
    expect(descreverConta({ ...vazio, conta: " 99 " })).toBe("Conta 99");
  });
});

describe("pixDaObservacao", () => {
  it("lê a chave como Compras escreve hoje", () => {
    expect(
      pixDaObservacao(
        "CHAVE PIX: 68 99939-1370 CLESIO. NF 4858 (CLESIO C SOUZA CORREIA LTDA)",
      ),
    ).toBe("68 99939-1370 CLESIO");
  });

  it("mantém email e CNPJ com pontos", () => {
    expect(pixDaObservacao("Pix: financeiro@loja.com.br")).toBe(
      "financeiro@loja.com.br",
    );
    expect(pixDaObservacao("pix - 12.345.678/0001-90; boleto não")).toBe(
      "12.345.678/0001-90",
    );
  });

  it("para na quebra de linha e no travessão de assunto", () => {
    expect(pixDaObservacao("PIX: 123\nNF 1")).toBe("123");
    expect(pixDaObservacao("PIX: 123 - obra Mâncio Lima")).toBe("123");
  });

  it("sem chave devolve null", () => {
    expect(pixDaObservacao(null)).toBeNull();
    expect(pixDaObservacao("Pagamento via PIX após entrega")).toBeNull();
  });
});

describe("destinoDoPagamento", () => {
  it("cadastro manda sobre a observação", () => {
    const destino = destinoDoPagamento(
      { ...vazio, chavePix: "11.222.333/0001-44" },
      "CHAVE PIX: outra",
    );
    expect(destino).toEqual({
      pix: "11.222.333/0001-44",
      conta: null,
      origem: "cadastro",
    });
  });

  it("cai na observação quando o cadastro está vazio", () => {
    expect(destinoDoPagamento(vazio, "CHAVE PIX: 68999")).toEqual({
      pix: "68999",
      conta: null,
      origem: "observacao",
    });
    expect(destinoDoPagamento(null, "CHAVE PIX: 68999")?.origem).toBe(
      "observacao",
    );
  });

  it("o campo do lançamento manda sobre cadastro e observação", () => {
    const destino = destinoDoPagamento(
      { ...vazio, chavePix: "cadastro" },
      "CHAVE PIX: observacao",
      "  Linha digitável 23790.12345 ...  ",
    );
    expect(destino).toEqual({
      informado: "Linha digitável 23790.12345 ...",
      pix: null,
      conta: null,
      origem: "lancamento",
    });
    expect(textoDestino(destino)).toBe("Linha digitável 23790.12345 ...");
  });

  it("campo do lançamento em branco cai no cadastro", () => {
    expect(
      destinoDoPagamento({ ...vazio, chavePix: "abc" }, null, "   ")?.origem,
    ).toBe("cadastro");
  });

  it("nada em lugar nenhum devolve null", () => {
    expect(destinoDoPagamento(vazio, "NF 1")).toBeNull();
  });
});

describe("textoDestino", () => {
  it("junta Pix e conta", () => {
    expect(
      textoDestino({ pix: "abc", conta: "Itaú · CC 1", origem: "cadastro" }),
    ).toBe("Pix abc · Itaú · CC 1");
    expect(textoDestino(null)).toBeNull();
  });
});
