import { describe, expect, it } from "vitest";
import { EMAILS_PADRAO, montarPedido } from "@/lib/emails";
import { lerLinhasXls } from "@/lib/documentos";
import { modeloDocumento, modeloMapa } from "@/lib/modelos-excel";
import { casarPrecos } from "@/lib/propostas";

const linhas = [
  { id: "a", artigo: "1.1", descricao: "Cabo <XG> 3G2,5", unidade: "m", quantidade: 1200.5 },
  { id: "b", artigo: "1.1", descricao: "Tomada schuko", unidade: "un", quantidade: 4 },
  { id: "c", artigo: "1.3", descricao: "Interruptor", unidade: null, quantidade: 1 },
];
const dados = { obra: "IE117 - Escola", familia: "CA - Cabos", fornecedor: "Cabos & Cia", utilizador: "Paulo" };

describe("email de pedido de cotação", () => {
  it("troca os campos e põe a lista de artigos no sítio de {itens}", () => {
    const e = montarPedido({ assunto: "{obra} - Pedido - {familia}", corpo: "Olá {fornecedor}\n\n{itens}\n\n{utilizador}" }, dados, linhas);
    expect(e.assunto).toBe("IE117 - Escola - Pedido - CA - Cabos");
    expect(e.texto).toContain("Olá Cabos & Cia");
    expect(e.texto).toContain("1.1 | Cabo <XG> 3G2,5 | 1200,5 m");
    expect(e.html).toContain("Cabo &lt;XG&gt; 3G2,5");
    expect(e.html).toContain("Olá Cabos &amp; Cia");
    expect(e.html.indexOf("<table")).toBeLessThan(e.html.indexOf("Paulo"));
  });
  it("sem {itens} no texto, a lista vai no fim", () => {
    expect(montarPedido({ assunto: "x", corpo: "Bom dia" }, dados, linhas).texto).toMatch(/Bom dia[\s\S]*Interruptor/);
  });
  it("o texto de origem usa só campos conhecidos", () => {
    const e = montarPedido(EMAILS_PADRAO.pedido_cotacao, dados, linhas);
    expect(e.assunto + e.texto).not.toMatch(/[{}]/);
  });
});

const lida = (x: object) => ({ referencia: null, designacao: "", quantidade: 1, unidade: null, preco_unitario: 0, desconto_pct: 0, ...x });
describe("preços da proposta em Excel", () => {
  it("casa pela descrição, mesmo com artigos repetidos, e aplica o desconto", () => {
    const r = casarPrecos(linhas, [
      lida({ referencia: "1.1", designacao: "TOMADA  SCHUKO", quantidade: 4, preco_unitario: 5, desconto_pct: 10 }),
      lida({ referencia: "1.1", designacao: "Cabo <XG> 3G2,5", quantidade: 1200.5, preco_unitario: 1.25 }),
    ]);
    expect(r.precos).toEqual({ a: 1.25, b: 4.5 });
    expect(r.extras).toEqual([]);
  });
  it("com outra descrição, casa pelo artigo só se não houver dúvida", () => {
    const r = casarPrecos(linhas, [lida({ referencia: "1.3", designacao: "Interruptor Efapel", preco_unitario: 3 }), lida({ referencia: "1.1", designacao: "Outra coisa", preco_unitario: 9 })]);
    expect(r.precos).toEqual({ c: 3 });
    expect(r.extras).toEqual(["Outra coisa"]);
  });
  it("linha sem preço não conta como preço zero; quantidade diferente dá aviso", () => {
    const r = casarPrecos(linhas, [lida({ designacao: "Interruptor", preco_unitario: 0 }), lida({ designacao: "Tomada schuko", quantidade: 2, preco_unitario: 5 })]);
    expect(r.precos).toEqual({ b: 5 });
    expect(r.avisos).toHaveLength(1);
  });
});

describe("modelo Excel da proposta", () => {
  it("ida e volta: o modelo do mapa preenchido casa todas as linhas, com artigos repetidos e descrições longas", async () => {
    const mapa = [
      ...linhas,
      { id: "d", artigo: "1.4", descricao: "Quadro, - (a) ".repeat(60).trim(), unidade: "un", quantidade: 1 },
      { id: "e", artigo: "1.4", descricao: "=Tubo\nVD 20", unidade: "m", quantidade: 30 },
    ];
    const { readSheet } = await import("read-excel-file/node");
    const folha = (await readSheet(await modeloMapa(mapa))) as unknown[][];
    expect(casarPrecos(mapa, lerLinhasXls(folha).linhas).precos).toEqual({}); // por preencher: nada a zero
    const cab = folha[0].indexOf("Preço unit.");
    folha.slice(1).forEach((l, i) => { l[cab] = i + 1; });
    const r = casarPrecos(mapa, lerLinhasXls(folha).linhas);
    expect(r).toEqual({ precos: { a: 1, b: 2, c: 3, d: 4, e: 5 }, avisos: [], extras: [] });
  });
  it("modelo de Documentos: a app reconhece todas as colunas e, vazio, não tem linhas", async () => {
    const { readSheet } = await import("read-excel-file/node");
    const folha = (await readSheet(await modeloDocumento())) as unknown[][];
    expect(lerLinhasXls(folha)).toEqual({ linhas: [], erros: [] });
    expect(lerLinhasXls([folha[0], ["R1", "Cabo", 2, "m", 1.5, 10]]).linhas).toEqual([
      { referencia: "R1", designacao: "Cabo", quantidade: 2, unidade: "m", preco_unitario: 1.5, desconto_pct: 10 }]);
  });
});
