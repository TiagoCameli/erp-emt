// @vitest-environment node
import { describe, expect, it } from "vitest";

import { CHAVE_FROTA } from "./calculo";
import { lancamentosNoRecorte, paraLancamentosCarretas, totaisPorOrigem } from "./lancamentos";

const BRUTO = [
  {
    origem: "gasto",
    chave: "r1",
    lancamento_id: "l1",
    numero: "LAN-2026-0100",
    centro_id: "c1",
    placa: "SQS7E01",
    mes: "2026-12",
    data: "2026-12-09",
    fornecedor: "Fornecedor de pneus",
    descricao: "10 PNEUS 295/80R22.5",
    categoria: "Manutenção de equipamentos",
    status: "a_pagar",
    pago: false,
    valor: "19480.00",
    litros: null,
  },
  {
    origem: "gasto",
    chave: "r2",
    lancamento_id: "l2",
    numero: "LAN-2026-0001",
    centro_id: "raiz",
    placa: null,
    mes: "2026-11",
    data: "2026-11-10",
    fornecedor: null,
    descricao: "Rateio da frota",
    categoria: "Seguros",
    status: "aprovado",
    pago: false,
    valor: "100.10",
    litros: null,
  },
  {
    origem: "parcela",
    chave: "p1-c2",
    lancamento_id: "l3",
    numero: "LAN-2026-0002",
    centro_id: "c2",
    placa: "SQU9D04",
    mes: "2026-12",
    data: "2026-12-20",
    fornecedor: "Banco",
    descricao: "Parcela 3 de 48",
    categoria: "Aquisição de Equipamento",
    status: "pago",
    pago: true,
    valor: "0.20",
    litros: null,
  },
  {
    origem: "diesel",
    chave: "s1",
    lancamento_id: null,
    numero: null,
    centro_id: "c1",
    placa: "SQS7E01",
    mes: "2026-10",
    data: "2026-10-01",
    fornecedor: null,
    descricao: "Motorista",
    categoria: "Diesel do tanque",
    status: null,
    pago: null,
    valor: "1000.00",
    litros: "500.000",
  },
  { origem: "outra", chave: "x" },
];

describe("paraLancamentosCarretas", () => {
  it("converte as linhas da RPC e descarta origem desconhecida", () => {
    const linhas = paraLancamentosCarretas(BRUTO);
    expect(linhas).toHaveLength(4);
    const [pneu, frota, parcela, diesel] = linhas!;
    expect(pneu).toMatchObject({ valor: 19480, grupo: "Manutenção", placa: "SQS7E01", pago: false, lancamentoId: "l1" });
    expect(frota).toMatchObject({ placa: CHAVE_FROTA, grupo: "Impostos e documentação" });
    expect(parcela).toMatchObject({ grupo: "Financiamento", pago: true });
    expect(diesel).toMatchObject({ lancamentoId: null, litros: 500, grupo: "Diesel do tanque", pago: null });
  });

  it("recusa o que não é lista", () => {
    expect(paraLancamentosCarretas({})).toBeNull();
  });
});

describe("lancamentosNoRecorte", () => {
  const linhas = paraLancamentosCarretas(BRUTO)!;

  it("recorta pelo período e ordena do mais recente", () => {
    const r = lancamentosNoRecorte(linhas, { de: "2026-11", ate: "2026-12", placa: "" });
    expect(r.map((l) => l.numero)).toEqual(["LAN-2026-0002", "LAN-2026-0100", "LAN-2026-0001"]);
  });

  it("com placa escolhida, o gasto da frota sai", () => {
    const r = lancamentosNoRecorte(linhas, { de: "2026-01", ate: "2026-12", placa: "sqs-7e01" });
    expect(r.map((l) => l.origem)).toEqual(["gasto", "diesel"]);
  });
});

describe("totaisPorOrigem", () => {
  it("soma em centavos", () => {
    expect(totaisPorOrigem(paraLancamentosCarretas(BRUTO)!)).toEqual({ gasto: 19580.1, parcela: 0.2, diesel: 1000 });
  });
});
