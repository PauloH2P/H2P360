import { describe, expect, it } from "vitest";
import { lerCsv, lerLinhasXls, linhasAImportar, moduloDe, origensDe, pendente, seriePara } from "@/lib/documentos";

describe("documentos", () => {
  it("módulo de permissões por natureza", () => {
    expect(moduloDe("requisicao")).toBe("requisicoes");
    expect(moduloDe("encomenda")).toBe("encomendas");
    expect(moduloDe("guia")).toBe("encomendas");
  });

  it("circuito: de onde cada documento importa linhas", () => {
    expect(origensDe("guia")).toEqual(["encomenda"]);
    expect(origensDe("encomenda")).toContain("requisicao");
    expect(origensDe("requisicao")).toEqual([]);
    expect(origensDe("xpto")).toEqual([]);
  });

  it("pendente nunca é negativo", () => {
    expect(pendente(10, 4)).toBe(6);
    expect(pendente(10, 12)).toBe(0);
    expect(pendente(0.3, 0.1)).toBe(0.2);
  });

  it("série por omissão: a ativa que cobre a data", () => {
    const s = [
      { id: "a", data_inicio: "2026-01-01", data_fim: "2026-12-31", ativo: true },
      { id: "b", data_inicio: "2027-01-01", data_fim: "2027-12-31", ativo: true },
      { id: "c", data_inicio: null, data_fim: null, ativo: false },
    ];
    expect(seriePara(s, "2027-03-01")?.id).toBe("b");
    expect(seriePara(s, "2030-01-01")?.id).toBe("a");
  });

  it("importar linhas: agrupar linhas iguais mantém todas as origens", () => {
    const base = { artigo_id: "x", referencia: "R1", designacao: "Cabo", unidade: "m", preco_unitario: 1, desconto_pct: 0, iva_pct: 23 };
    const ls = [{ ...base, id: "1", a_levar: 10 }, { ...base, id: "2", a_levar: 5 }, { ...base, id: "3", designacao: "Tubo", a_levar: 2 }, { ...base, id: "4", a_levar: 0 }];
    const sem = linhasAImportar(ls, false);
    expect(sem).toHaveLength(3);
    const com = linhasAImportar(ls, true);
    expect(com).toHaveLength(2);
    expect(com[0].quantidade).toBe(15);
    expect(com[0].origens).toEqual([{ id: "1", quantidade: 10 }, { id: "2", quantidade: 5 }]);
  });

  it("Excel: encontra os cabeçalhos, lê números pt-PT e ignora linhas vazias", () => {
    const folha = [
      ["Mapa de quantidades"],
      ["Ref.", "Descrição", "Un.", "Qtd.", "Preço unitário", "Desc. %"],
      ["CAB-1", "Cabo 3G2,5", "m", "1.250,5", "0,85", ""],
      [null, null, null, null],
      ["", "Caixa de derivação", "un", 12, 3.2, 10],
      ["", "Linha a zero", "un", 0, 1, 0],
      ["X", "Má", "un", "abc", 1, 0],
    ];
    const r = lerLinhasXls(folha);
    expect(r.linhas).toEqual([
      { referencia: "CAB-1", designacao: "Cabo 3G2,5", quantidade: 1250.5, unidade: "m", preco_unitario: 0.85, desconto_pct: 0 },
      { referencia: null, designacao: "Caixa de derivação", quantidade: 12, unidade: "un", preco_unitario: 3.2, desconto_pct: 10 },
    ]);
    expect(r.erros).toEqual(["Linha 7: quantidade inválida."]);
    expect(lerLinhasXls([["a", "b"], [1, 2]]).erros[0]).toMatch(/cabeçalhos/);
  });

  it("CSV com ; e aspas", () => {
    expect(lerCsv('\uFEFFRef;Designação;Qtd\r\nA;"Tubo; 20mm";3\n')).toEqual([["Ref", "Designação", "Qtd"], ["A", "Tubo; 20mm", "3"]]);
  });
});
