import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import readExcel from "read-excel-file/node";
import { diasDoPeriodo, mesDoAuto, mesCurto, nomeExcelAuto, pastaDoMes, porDia, totaisAuto } from "@/lib/autos-horas";
import type { LinhaMapa, Mapa, PropostaMapa } from "@/lib/dados/mapas";
import { excelAuto } from "@/lib/excel-auto";
import { excelMapa, letra, nomeExcelMapa } from "@/lib/excel-mapa";
import { lerLinhasMapa } from "@/lib/fluxo";

const guardar = (nome: string, b: Buffer) => { if (process.env.XLS) writeFileSync(`${process.env.XLS}/${nome}.xlsx`, b); };
const folha = async (b: Buffer) => (await readExcel(b))[0] as unknown as { sheet: string; data: unknown[][] };

const mapa = { obra: "IE117", obra_nome: "SPARK & Cª", familia: "CA", tipo: "material", objetivo_pct: 10, proposta_id: "p2" } as Mapa;
const linhas: LinhaMapa[] = [
  { id: "a", artigo: "1.1", descricao: "Cabo <XG> 3G2,5", unidade: "m", quantidade: 100, venda_unit: 2, seco_unit: 1.5 },
  { id: "b", artigo: null, descricao: "Caminho de cabos", unidade: "m", quantidade: 10, venda_unit: 12.345, seco_unit: 8 },
];
const proposta = (id: string, fornecedor: string, precos: Record<string, number>, valor: number | null = null) => ({ id, fornecedor, precos, valor }) as PropostaMapa;

describe("Excel do mapa comparativo", () => {
  it("tem a disposição do modelo, os totais e volta a ser lido pela app", async () => {
    const b = await excelMapa(mapa, linhas, [proposta("p1", "Cabos Norte", { a: 1.4 }), proposta("p2", "Cabos Sul", { a: 1.3, b: 7 }), proposta("p3", "Global Lda", {}, 180)]);
    guardar("mapa", b);
    const f = await folha(b);
    expect(f.sheet).toBe("MC_");
    expect(f.data[2][3]).toBe("IE117"); expect(f.data[2][8]).toBe("CA");
    expect(f.data[5].filter(Boolean).slice(-3)).toEqual(["Cabos Norte", "Cabos Sul", "Global Lda"]);
    const totais = f.data[6];
    expect([totais[7], totais[9], totais[10], totais[11]]).toEqual([323.45, 230, 0.1, 207]);
    expect([totais[13], totais[15], totais[17]]).toEqual([140, 200, 180]);
    const lido = lerLinhasMapa(f.data)!;
    expect(lido.erros).toEqual([]);
    expect(lido.linhas.map(({ artigo, descricao, quantidade, familia, venda_unit, seco_unit }) => ({ artigo, descricao, quantidade, familia, venda_unit, seco_unit })))
      .toEqual(linhas.map(({ artigo, descricao, quantidade, venda_unit, seco_unit }) => ({ artigo, descricao, quantidade, familia: "CA", venda_unit, seco_unit })));
  });
  it("usa o modelo da mão de obra nos mapas de mão de obra e na família MO, sem limite de fornecedores", async () => {
    expect(nomeExcelMapa(mapa)).toBe("MC_IE117_CA");
    expect(nomeExcelMapa({ ...mapa, tipo: "mao_obra" })).toBe("MC_IE117_MO_CA");
    expect(nomeExcelMapa({ ...mapa, familia: "MO" })).toBe("MC_IE117_MO");
    const b = await excelMapa({ ...mapa, familia: "MO" }, linhas, Array.from({ length: 12 }, (_, i) => proposta(`x${i}`, `F${i}`, { a: i + 1 })));
    const f = await folha(b);
    expect(f.sheet).toBe("MC_MO"); expect(f.data[4]).toContain("SECO (Mão de Obra)"); expect(f.data[5]).toContain("F11");
    expect([letra(1), letra(26), letra(27), letra(36)]).toEqual(["A", "Z", "AA", "AJ"]);
  });
});

describe("auto de horas de um subempreiteiro", () => {
  const auto = { obra: "IE101", obra_nome: "MARL", empresa: "Electricverse", inicio: "2026-10-26", fim: "2026-11-25" };
  const horas = [
    { data: "2026-10-26", funcionario: "Ana Sá", horas: 8, valor_hora: 14 }, { data: "2026-10-26", funcionario: "Rui Paz", horas: 7.5, valor_hora: 16.55 },
    { data: "2026-10-28", funcionario: "Ana Sá", horas: 4, valor_hora: 14 },
  ];
  it("o mês é o que tem mais dias e dá o nome da pasta e do ficheiro", () => {
    expect(mesDoAuto(auto.inicio, auto.fim)).toBe("2026-11");
    expect(pastaDoMes("2026-11")).toBe("2026-11 NOV"); expect(mesCurto("2026-02")).toBe("FEV26");
    expect(nomeExcelAuto(auto)).toBe("IE101 - MARL_NOV26_Electricverse");
  });
  it("mantém o período do mapa, com os dias sem trabalho", () => {
    expect(diasDoPeriodo(auto.inicio, auto.fim)).toHaveLength(31);
    expect(diasDoPeriodo("2026-11-02", "2026-11-01")).toEqual([]);
    expect(porDia(auto.inicio, "2026-10-28", horas).map((d) => d.linhas.length)).toEqual([2, 0, 1]);
    expect(totaisAuto(horas)).toEqual({ horas: 19.5, valor: 292.13 });
  });
  it("Excel com uma linha por funcionário e dia, uma por dia sem trabalho e os totais", async () => {
    const b = await excelAuto({ ...auto, observacoes: "Sem acidentes", validado: "Paulo Ferreira, 28/12/2026", linhas: horas });
    guardar("auto", b);
    const f = await folha(b);
    expect(f.sheet).toBe("Auto");
    expect(f.data[2][1]).toBe("Electricverse"); expect(f.data[4][1]).toBe("IE101 - MARL");
    expect((f.data[7][0] as Date).toISOString().slice(0, 10)).toBe("2026-10-26");
    expect(f.data[8].slice(3, 7)).toEqual(["Rui Paz", 7.5, 16.55, 124.13]);
    expect(f.data[9].slice(1, 4)).toEqual([27, "Terça-feira", null]);
    const total = f.data.find((l) => l.includes("TOTAL"))!;
    expect([total[4], total[6]]).toEqual([19.5, 292.13]);
    expect(f.data.filter((l) => typeof l[1] === "number")).toHaveLength(31);
  });
});
