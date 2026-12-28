import { describe, expect, it } from "vitest";
import { comTitulos, dataEnvio, escolherFolhas, lerContabilidade, lerContrato, lerFaturasTOConline, lerQuantidade, numeroFatura, obraDoTexto, pctEstrutura, totaisAuto } from "@/lib/financeiro";

const doc = (id: number, a: object) => ({ id: String(id), attributes: { document_type: "FT", document_no: `FT 26/${id}`, date: "2026-11-30", status: 1, net_total: 100, ...a } });

describe("financeiro", () => {
  it("obra e número de fatura escritos de várias formas", () => {
    expect(["Obra IE-104 X", "ie 024.9", "IE1045", "nada"].map((t) => obraDoTexto(t))).toEqual(["IE104", "IE024.9", null, null]);
    expect([numeroFatura("ft  2026/12"), numeroFatura(" "), numeroFatura(null)]).toEqual(["FT 2026/12", null, null]);
  });
  it("faturas do TOConline: nota de crédito negativa, o que não é fatura fica de fora", () => {
    const r = lerFaturasTOConline({ data: [doc(1, { external_reference: "IE104" }), doc(2, { document_type: "NC", document_no: "NC 26/2" }), doc(3, { document_type: "GT" }), doc(4, { status: 0 })] })!;
    expect(r.ids).toHaveLength(4);
    expect(r.faturas.map((f) => [f.numero, f.total_liquido, f.obra])).toEqual([["FT 26/1", 100, "IE104"], ["NC 26/2", -100, null]]);
    expect(lerFaturasTOConline({ erro: 1 })).toBeNull();
  });
  it("centros de custo: estrutura por mês e faturas somadas por número", () => {
    const r = lerContabilidade([["Título"], ["Cod. Centro de custo", "Cod. Conta", "Data", "Doc. Comercial", "Doc", "Débito", "Movimento"],
      ["EST_Estrutura", "62", "2026-11-03", "", "", 100, 100], ["EST_Estrutura", "62", "2026-11-04", "", "", 0, -30], ["Férias", "63", "2026-11-05", "", "", 20, 15],
      ["IE104", "72", "2026-11-30", "FT 26/1", "FT", 0, -80], ["IE104", "72", "2026-11-30", "FT 26/1", "FT", 0, -20], ["IE104", "62", "2026-11-30", "FC 1", "FC", 50, 50]])!;
    expect([...r.estrutura]).toEqual([["2026-11-01", 115]]);
    expect(r.faturas.map((f) => [f.numero, f.total_liquido, f.obra])).toEqual([["FT 26/1", 100, "IE104"]]);
    expect(lerContabilidade([["Outra"]])).toBeNull();
    expect([pctEstrutura(10, 200), pctEstrutura(0, 200), pctEstrutura(10, 0)]).toEqual([0.05, null, null]);
  });
  const folha = [["Pos.", "Designação", "Uc", "Qt. Contrato", "Preço", "Auto nº1"], [null, null, null, null, "Valor Unit."], ["1", "Capítulo"], ["1.1", "Cabo", "m", 10, 2.5, 4]];
  it("Excel dos autos: títulos, artigos e quantidades; a folha do subempreiteiro fica de fora", () => {
    const c = lerContrato(folha)!;
    expect(c.linhas.map((l) => [l.artigo, l.quantidade, l.preco_unit])).toEqual([["1", null, null], ["1.1", 10, 2.5]]);
    expect(c.autos.map((a) => [a.numero, [...a.quantidades]])).toEqual([[1, [[1, 4]]]]);
    const r = escolherFolhas([{ sheet: "Mão de Obra", data: [["Subempreiteiro:"], ...folha] }, { sheet: "Autos", data: folha }, { sheet: "Trabalhos a mais", data: folha }]);
    expect(Object.keys(r.contratos).sort()).toEqual(["contratual", "trabalhos_mais"]);
    expect(r.ignoradas).toEqual(["Mão de Obra"]);
  });
  it("data de envio com o ano trocado", () => {
    expect([dataEnvio("2026-01", "2025-01-31"), dataEnvio("2026-01", "2026-02-02"), dataEnvio("2026-01", "2026-09-01")]).toEqual(["2026-01-31", "2026-02-02", null]);
  });
  it("totais, títulos das linhas escolhidas e quantidades escritas à mão", () => {
    const l = (id: string, quantidade: number | null, atual = 0, anterior = 0) => ({ id, quantidade, preco_unit: quantidade === null ? null : 1.005, atual, anterior });
    expect(totaisAuto([l("a", 100, 10, 20), l("b", 50)])).toEqual({ contrato: 150.75, anterior: 20.1, atual: 10.05, acumulado: 30.15, saldo: 120.6 });
    const linhas = [l("T1", null), l("a", 1), l("T2", null), l("T2.1", null), l("b", 1, 5), l("T3", null)];
    expect(comTitulos(linhas, (x) => x.atual !== 0).map((x) => x.id)).toEqual(["T2", "T2.1", "b"]);
    expect(["1.234,5", "12.5", "", "-3", "abc", "1,2,3"].map(lerQuantidade)).toEqual([1234.5, 12.5, 0, -3, null, null]);
  });
});
