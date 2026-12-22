import { describe, expect, it } from "vitest";
import { diferenca, lerCodigoQr, lerLinhasMapa, numeroCelula, proximoCodigo } from "@/lib/fluxo";

const CAB = ["ARTIGO", "DESCRIÇÃO", "UN", "QT", "FAM.", "VENDA (Mão de Obra)", null, "SECO (Mão de Obra)", null, "Seco Objectivo"];

describe("fluxo", () => {
  it("lê as linhas do mapa e deixa de fora capítulos e quantidade zero", () => {
    const r = lerLinhasMapa([["Obra X"], CAB, [null, null, null, null, null, "P. UN.", "P. TOTAL", "P. UN.", "P. TOTAL"],
      ["1", "ELÉTRICAS"], ["1.1", "Cabo", "m", 10, "cab", 2, 20, "1,50", 15, 13.5], ["1.2", "Nada", "m", 0, "CAB", 1, 0, 1, 0]]);
    expect(r?.erros).toEqual([]);
    expect(r?.linhas).toEqual([{ artigo: "1.1", descricao: "Cabo", unidade: "m", quantidade: 10, familia: "CAB", venda_unit: 2, seco_unit: 1.5 }]);
  });
  it("folha sem cabeçalhos devolve null; linha sem família dá erro", () => {
    expect(lerLinhasMapa([["Capa"], ["x", 1]])).toBeNull();
    expect(lerLinhasMapa([CAB, ["1.1", "Cabo", "m", 10, null, 2, 20, 1, 10]])?.erros).toHaveLength(1);
  });
  it("números pt-PT", () => {
    expect(numeroCelula("1 234,50 €")).toBe(1234.5);
    expect(numeroCelula("1.234,5")).toBe(1234.5);
    expect(numeroCelula("abc")).toBeNull();
  });
  it("próximo código e diferenças", () => {
    expect(proximoCodigo(["IE117", "IE099", "XX900"], "IE")).toBe("IE118");
    expect(proximoCodigo([], "H2P")).toBe("H2P001");
    expect(diferenca(100, 90.5)).toBe(9.5);
    expect(diferenca(100, null)).toBeNull();
  });
  it("QR code: link da app ou código livre", () => {
    const id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1";
    expect(lerCodigoQr(`https://app.pt/ferramentas/${id}`)).toEqual({ tipo: "ferramentas", id });
    expect(lerCodigoQr(" F001 ")).toEqual({ codigo: "F001" });
    expect(lerCodigoQr("  ")).toBeNull();
  });
});
