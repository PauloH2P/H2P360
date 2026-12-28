import { describe, expect, it } from "vitest";
import { euro, margemObra } from "@/lib/compras";
import { numeroDoc } from "@/lib/documentos";
import { decimalOpc, nifOpc, nifValido } from "@/lib/validacao";

describe("compras", () => {
  it("margem prevista e formatos", () => {
    expect(margemObra({ valor_adjudicado: 100000, comprometido: 60000, mao_obra: 15000 })).toEqual({ custo: 75000, margem: 25000, margem_pct: 25 });
    expect(margemObra({ valor_adjudicado: null, comprometido: 1, mao_obra: 0 }).margem).toBeNull();
    expect(euro(1599.56).replace(/\s/g, " ")).toBe("1 599,56 €");
    expect(numeroDoc("ENC", "2026", 7)).toBe("ENC 2026/0007");
    expect(numeroDoc("REQ", "TS002", 2)).toBe("REQ TS002/0002");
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
