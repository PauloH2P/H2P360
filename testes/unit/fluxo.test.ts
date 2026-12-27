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
  // Cabeçalhos do "Mapa Comparativo" dos orçamentos H2P: o seco está dividido em material e mão de obra na linha de baixo.
  const MC = [
    [null, "ARTIGO", "DESCRIÇÃO", "UN", "QT", "FAM.", "Preço ao Cliente", null, "Preço seco  (Comercial)", null, null, null, "Fornecedores | Subempreiteiros", null, "Seco Objectivo (%)"],
    [null, null, null, null, null, null, "P. UN.", "P. TOTAL", "MATERIAL", null, "MÃO-DE-OBRA"],
    [null, null, null, null, null, null, null, null, "P.UN.", "P.TOTAL", "P.UN.", "P.TOTAL"],
    [null, "1.1.1", "Q.ENTRADA", "un", 2, "QE", 2641.18, 5282.36, 1644, 3288, 124, 248],
  ];
  it("mapa H2P, material: venda = preço ao cliente, seco = material", () => {
    expect(lerLinhasMapa(MC, "material")).toMatchObject({ erros: [], linhas: [{ venda_unit: 2641.18, seco_unit: 1644 }] });
  });
  it("mapa H2P, mão de obra: só seco, porque a venda já está no mapa de material", () => {
    expect(lerLinhasMapa(MC, "mao_obra")).toMatchObject({ erros: [], linhas: [{ venda_unit: 0, seco_unit: 124 }] });
  });
  it("MC_MO: a mão de obra está sozinha na linha de baixo", () => {
    const mo = [["ARTIGO", "DESCRIÇÃO", "UN", "QT", "FAM."], [null, null, null, null, null, "MÃO-DE-OBRA"], [null, null, null, null, null, "P.UN."], ["1.1", "Cabo", "m", 4, "CA", 0.62]];
    expect(lerLinhasMapa(mo, "mao_obra")).toMatchObject({ erros: [], linhas: [{ seco_unit: 0.62 }] });
  });
  it("sem coluna de preço seco dá erro em vez de importar a zeros", () => {
    const r = lerLinhasMapa([["ARTIGO", "DESCRIÇÃO", "UN", "QT", "FAM.", "PREÇO"], ["1.1", "Cabo", "m", 4, "CA", 5]], "material");
    expect(r?.erros).toEqual([expect.stringContaining("preço seco")]);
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
