import { describe, expect, it } from "vitest";
import { alertasEncomenda, estadoCalculado, euro, margemObra, numeroEncomenda } from "@/lib/compras";
import { decimalOpc, nifOpc, nifValido } from "@/lib/validacao";

describe("compras", () => {
  it("estado: fecho automático pelas guias e faturas", () => {
    const l = (quantidade: number, recebida: number) => ({ quantidade, recebida });
    expect(estadoCalculado("rascunho", [l(2, 2)], 10, 10)).toBe("rascunho");
    expect(estadoCalculado("anulada", [l(2, 2)], 10, 10)).toBe("anulada");
    expect(estadoCalculado("enviada", [l(2, 0)], 10, 0)).toBe("enviada");
    expect(estadoCalculado("enviada", [l(2, 1), l(1, 0)], 10, 0)).toBe("parcial");
    expect(estadoCalculado("parcial", [l(2, 2), l(1, 1)], 10, 0)).toBe("entregue");
    expect(estadoCalculado("entregue", [l(2, 2)], 10, 10)).toBe("faturada");
    expect(estadoCalculado("parcial", [l(2, 1)], 10, 4)).toBe("parcial");
    // Apagar uma guia volta atrás
    expect(estadoCalculado("entregue", [l(2, 0)], 10, 0)).toBe("enviada");
  });

  it("alertas: encomenda a 0 € e entrega em atraso", () => {
    const hoje = new Date("2026-12-20T10:00:00");
    expect(alertasEncomenda({ estado: "enviada", total: 0, n_linhas: 2, data_entrega_prevista: null }, hoje)[0].texto).toBe("Encomenda a 0 €");
    expect(alertasEncomenda({ estado: "anulada", total: 0, n_linhas: 0, data_entrega_prevista: null }, hoje)).toEqual([]);
    expect(alertasEncomenda({ estado: "enviada", total: 5, n_linhas: 1, data_entrega_prevista: "2026-12-10" }, hoje)[0].texto).toMatch(/atraso/);
    expect(alertasEncomenda({ estado: "entregue", total: 5, n_linhas: 1, data_entrega_prevista: "2026-12-10" }, hoje)).toEqual([]);
  });

  it("margem prevista e formatos", () => {
    expect(margemObra({ valor_adjudicado: 100000, comprometido: 60000, mao_obra: 15000 })).toEqual({ custo: 75000, margem: 25000, margem_pct: 25 });
    expect(margemObra({ valor_adjudicado: null, comprometido: 1, mao_obra: 0 }).margem).toBeNull();
    expect(euro(1599.56).replace(/\s/g, " ")).toBe("1 599,56 €");
    expect(numeroEncomenda(2026, 7)).toBe("ENC 2026/0007");
  });

  it("NIF e decimais", () => {
    expect(nifValido("501442600")).toBe(true);
    expect(nifValido("501442601")).toBe(false);
    expect(nifOpc.parse("PT 501 442 600")).toBe("501442600");
    expect(nifOpc.parse("")).toBeNull();
    expect(() => nifOpc.parse("123")).toThrow();
    const q = decimalOpc(0.001, 1000, 3, "Quantidade");
    expect(q.parse("2,5")).toBe(2.5);
    expect(() => q.parse("0")).toThrow();
    expect(() => q.parse("1,2345")).toThrow();
  });
});
