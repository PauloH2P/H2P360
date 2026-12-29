import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { expressao } from "@/lib/orcamento/expressao";
import correcoes from "@/lib/orcamento/correcoes-familias.json";
import { lerLivro, numeroVisivel } from "@/lib/orcamento/livro";
import { type Folha, codigoNormal, juntarIted, lerMqt, resumir } from "@/lib/orcamento/mqt";
import { escolherMapas } from "@/lib/orcamento/nomes";
import { preencherSecos } from "@/lib/orcamento/secos";
import { obrasRepetidas } from "@/lib/pedido-orcamento";
import { MAPA_EXEMPLO, gerarMapa, gerarModelo } from "../livro-orcamento.mjs";

const folha = (linhas: (string | number | null)[][]): Folha => ({ nome: "MQT", linhas: linhas.map((l) => l.map((v) => (v === null ? undefined : { v, t: String(v).replace(".", typeof v === "number" ? "," : ".") }))) });
const siglas = (linhas: (string | number | null)[][]) => lerMqt([folha([["Código", "Descrição", "Un", "Quant."], ...linhas])])!.linhas.filter((l) => l.un).map((l) => l.familia);
const exemplo = () => lerMqt(lerLivro(gerarMapa(MAPA_EXEMPLO)))!;
const secos = (d: Uint8Array) => { const z = unzipSync(d); return { z, s: strFromU8(z["xl/worksheets/sheet2.xml"]) }; };
const formula = (s: string, ref: string) => new RegExp(`<c r="${ref}"[^>]*><f[^>]*>([^<]*)`).exec(s)?.[1];

describe("mapa de quantidades", () => {
  it("lê códigos, unidades e quantidades, e dá as siglas", () => {
    expect(exemplo().linhas.map((l) => [l.codigo, l.un, l.quant, l.familia])).toEqual([
      ["1", "", null, ""], ["1.1", "", null, ""], ["1.1.1", "MT", 120.5, "CA"], ["1.1.2", "ML", 40, "TU"],
      ["1.2", "", null, ""], ["1.2.1", "UN", 12, "ILN"], ["1.2.2", "UN", null, "ILN"], ["1.3", "", null, ""], ["1.3.1", "UN", 1.5, "??"],
      ["2", "", null, ""], ["2.1", "", null, ""], ["2.1.1", "UN", 8, "RE"],
    ]);
  });
  it("lê o .xls antigo como o .xlsx", () => {
    expect(lerMqt(lerLivro(readFileSync("testes/unit/dados/mapa.xls")))!.linhas).toEqual(lerMqt(lerLivro(readFileSync("testes/unit/dados/mapa.xlsx")))!.linhas);
  });
  it("código guardado como número: 4,1 é 4.10 quando a linha seguinte o diz", () => {
    const m = lerMqt([folha([["Item", "Designação", "Unid.", "Qtd."], [4.1, "ILUMINAÇÃO"], ["4.10.1", "Luminária", "un", 1], [7.3, "TOMADAS"], ["7.4", "Tomada", "un", 1]])])!;
    expect(m.linhas.map((l) => l.codigo)).toEqual(["4.10", "4.10.1", "7.3", "7.4"]);
    expect(m.linhas[1].familia).toBe("ILN");
  });
  it("capítulos numerados só no título, gralhas e mapas sem código por artigo", () => {
    expect(siglas([["01.05", "16. INFRAESTRUTURA DE ELETRICIDADE"], [null, "16.01 QUADROS ELÉTRICOS"], ["16.01.01", "Q.E. Geral", "un", 1]])).toEqual(["QE"]);
    expect(siglas([["1", "INSTALAÇÕES ELÉTRICAS"], ["1.1", "Equipamento"], ["1.1.1", "Tubagem Tubo de plástico do tipo: - VD 20mm", "m", 1], ...Array.from({ length: 10 }, () => [null, "- VD 25mm", "m", 1])])).toEqual(Array(11).fill("TU"));
  });
  it("telecomunicações: tudo o que não é tubo, caixa ou esteira é RE", () => {
    expect(siglas([["1", "ITED"], ["1.1", "Material"], ["1.1.1", "Tubo VD32", "m", 1], ["1.1.2", "Calha técnica", "m", 1], ["1.1.3", "Bastidor", "un", 1], ["1.1.4", "Cabo H07V-K", "m", 1]])).toEqual(["TU", "CC", "RE", "CA"]);
  });
  it("todas as correções da equipa são expressões válidas", () => {
    for (const [p, c] of correcoes) { expressao(p); if (c) expressao(c); }
    expect(expressao(String.raw`^INSTALAÇÃO\b`).test("instalação de")).toBe(true);
    expect(expressao(String.raw`\bCAO\b`).test("ÇCAO")).toBe(false);
  });
  it("junta o mapa de ITED com os códigos marcados e avisa do que falta", () => {
    const l = juntarIted(exemplo(), lerMqt([folha([["Item", "Artigo", "Un", "Quant."], ["1.1", "Tomada RJ45", "un", 2]])], "ITED")!);
    expect(l.at(-1)).toMatchObject({ codigo: "ITED.1.1", familia: "RE" });
    const r = resumir(exemplo().linhas);
    expect(r.artigos).toBe(6);
    expect(r.avisos.join(" ")).toMatch(/1\.3\.1.*Sem quantidade no mapa: 1\.2\.2.*1\.3\.1 \(1,5\)/);
  });
  it("escolhe o ficheiro pelo nome e, na dúvida, não escolhe", () => {
    expect(escolherMapas(["a.pdf", "Elétricas.xlsx"])).toEqual(["Elétricas.xlsx"]);
    expect(escolherMapas(["MQT.xls", "Preços.xlsx", "~$MQT.xls"])).toEqual(["MQT.xls"]);
    expect(escolherMapas(["MQT ITED.xlsx", "MQT Eletricidade.xlsx"])).toEqual(["MQT Eletricidade.xlsx", "MQT ITED.xlsx"]);
    expect(escolherMapas(["MQT A.xlsx", "MQT B.xlsx"])).toEqual([]);
  });
  it("números como o Excel os mostra", () => {
    expect([numeroVisivel(4.1, "0.00"), numeroVisivel(4.1, "General"), numeroVisivel(0.1 + 0.2, "General"), numeroVisivel(7, "00"), codigoNormal("08.1.02.")]).toEqual(["4,10", "4,1", "0,3", "07", "8.1.2"]);
  });
});

describe("folha Orç_SECOS", () => {
  it("escreve B a F, mantém as fórmulas e não mexe nas outras folhas", () => {
    const modelo = gerarModelo(), e = preencherSecos(modelo, exemplo().linhas), { z, s } = secos(e.dados), antes = unzipSync(modelo);
    expect([e.de, e.ate, e.inseridas]).toEqual([5, 16, 0]);
    for (const n of ["xl/worksheets/sheet1.xml", "xl/worksheets/sheet3.xml"]) expect(strFromU8(z[n])).toBe(strFromU8(antes[n]));
    expect(formula(s, "G9")).toBe('IF(D9=0,"",R9+T9)');
    expect(formula(s, "H9")).toBe('IF(E9&gt;0,E9*G9,"A5 ")');
    expect(formula(s, "T9")).toBe('IF($O9="","",(SUM(Dados!$D$17))*O9)');
    expect(formula(s, "A19")).toContain('"Falta MAT"');
    expect(s).toContain("cabo XZ1 3G2,5 &amp; acessórios\nincluindo ligações");
    expect(z["xl/calcChain.xml"]).toBeUndefined();
    expect(strFromU8(z["xl/workbook.xml"])).toContain('fullCalcOnLoad="1"');
    const f = lerLivro(e.dados)[1].linhas;
    expect(f[6].slice(1, 6).map((c) => c?.v)).toEqual(["1.1.1", "Fornecimento e montagem de cabo XZ1 3G2,5 & acessórios\nincluindo ligações", "MT", 120.5, "CA"]);
  });
  it("mapa maior do que o modelo: insere linhas e estende totais, FECHO e filtro", () => {
    const l = Array.from({ length: 30 }, (_, i) => ({ codigo: `1.${i + 1}`, descricao: "Cabo", un: "MT", quant: 1, familia: "CA" }));
    const e = preencherSecos(gerarModelo(), l), { z, s } = secos(e.dados), fim = 20 + e.inseridas;
    expect(e.ate).toBe(34);
    expect(e.inseridas).toBe(34);
    expect(formula(s, "H4")).toBe(`SUM(H5:H${fim})`);
    expect(formula(s, "G34")).toBe('IF(D34=0,"",R34+T34)');
    expect(formula(s, `G${fim}`)).toBe(`IF(D${fim}=0,"",R${fim}+T${fim})`);
    expect(s).toContain(`<autoFilter ref="B4:W${fim}"/>`);
    expect(s).toContain(`<mergeCell ref="B${fim + 1}:W${fim + 1}"/>`);
    expect(strFromU8(z["xl/worksheets/sheet3.xml"])).toContain(`Orç_SECOS!$F$5:$F$${fim},"CA",Orç_SECOS!$H$5:$H$${fim}`);
    expect(strFromU8(z["xl/workbook.xml"])).toContain(`Orç_SECOS!$B$4:$W$${fim}`);
    const ns = [...s.matchAll(/<row r="(\d+)"/g)].map((m) => Number(m[1]));
    expect(ns).toEqual([...new Set(ns)].sort((a, b) => a - b));
  });
  it("nunca escreve por cima de uma folha com artigos", () => {
    const e = preencherSecos(gerarModelo(), exemplo().linhas);
    expect(() => preencherSecos(e.dados, exemplo().linhas)).toThrow("já tem dados até à linha 16");
  });
});

it("orçamentos com o mesmo nome de obra", () => {
  const p = ["H2P1407 - D - ORÇ - Hospital Egas Moniz", "H2P900 - ORC - NORMAL - hospital  egas-moniz", "H2P901 - M - ORÇ - Hospital Egas Moniz - Fase 2", "H2P902 - Hotel do Mar", "H2P99999 - ORÇ - XXXXXX", "Outra pasta"];
  expect(obrasRepetidas("Hospital Egas Moniz", p)).toEqual({ iguais: [p[0], p[1]], parecidos: [p[2]] });
  expect(obrasRepetidas("Escola", p)).toEqual({ iguais: [], parecidos: [] });
});
