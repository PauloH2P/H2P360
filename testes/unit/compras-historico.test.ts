import { describe, expect, it } from "vitest";
import { encontrarFornecedor, lerComprasHistorico } from "@/lib/compras-historico";

const CAB = ["OBRA ", "ESPECIALIDADE", "VENDA ", "SECO ", "OBJETIVO", "COMPRA", "DATA", "OBS", " FORNECEDOR", "Dif. Seco"];
const TOTAIS = [null, null, 100, 90, 80, 70, null, null, null, 1, 1, "COMENTÁRIOS"];

describe("histórico do COMPRAS", () => {
  it("lê linhas, subobras, menos-valias e anulados; salta totais e linhas sem valores", () => {
    const r = lerComprasHistorico([[null], CAB, TOTAIS,
      ["IE-001 - TRINDADE HUB", "CA - Cabos", 21977.654, 16109.5, 14498.55, 13412.5, new Date("2022-11-15T00:00:00Z"), "Nota", "X", 1, 1, "bame"],
      ["IE-024.9 - MMC - Fase 0", "MO - Mão Obra", " - ", -100, -90, null, null, null, -55000],
      ["IE-069 - Escola", "GG - Grupo Gerador", 1, 1, 1, 10, null, "Anulado", "GRUPEL"], ["IE-099 - ", null, null, 0]])!;
    expect(r.erros).toEqual([]);
    expect(r.vazias).toBe(1);
    expect([...r.obras]).toEqual([["IE001", "TRINDADE HUB"], ["IE024.9", "MMC - Fase 0"], ["IE069", "Escola"], ["IE099", ""]]);
    expect(r.linhas[0]).toMatchObject({ linha: 4, familia: "CA", familia_nome: "Cabos", venda: 21977.65, data: "2022-11-15", observacoes: "Nota · bame", anulado: false });
    expect(r.linhas[1]).toMatchObject({ tipo: "mao_obra", venda: null, seco: -100, compra: null, fornecedor_texto: null });
    expect(r.linhas[2].anulado).toBe(true);
  });
  it("outra folha devolve null; especialidade em falta com valores dá erro", () => {
    expect(lerComprasHistorico([["DATA", "OBRA", "COMPRA"]])).toBeNull();
    expect(lerComprasHistorico([CAB, ["IE-001 - A", null, 5]])!.erros).toHaveLength(1);
  });
  it("fornecedores: só quando não há dúvida", () => {
    const f = ["BARCELTÉCNICA – MATERIAL", "PJL PEREIRA", "BRUNO BARBOSA CONFEITARIAS", "BRUNO RICARDO LOPES - ELETRICIDADE", "APLICACIONES S.A.", "APLICACIONES SA", "RODEL - RODRIGUES", "D. F. BLOCK, LDA"].map((nome) => ({ id: nome, nome }));
    const e = (t: string) => encontrarFornecedor(t, f);
    expect(e("Barcelténica")).toBe(f[0].id);
    for (const t of ["PJL", "PJLPERIRA", "Plpj", "pjlp"]) expect(e(t)).toBe(f[1].id);
    expect(e("Bruno")).toBe(f[3].id);
    expect(e("DF BLOCK")).toBe(f[7].id);
    for (const t of ["aplicaciones", "PJL + Rodel", "OBO - RODEL", "Estimado"]) expect(e(t)).toBeNull();
  });
});
