import { expect, test } from "vitest";
import { lerListaArtigos, lerNumero, planoFornecedor, planoGeral, type ArtigoBase } from "@/lib/artigos-excel";

const t = { familias: [{ codigo: "CA", nome: "Cabos" }, { codigo: "AP", nome: "Aparelhagem" }], unidades: ["un", "ml"] };
const a = (x: Partial<ArtigoBase>): ArtigoBase => ({ referencia: "R1", designacao: "Fio", familia_codigo: "CA", unidade: "ml", marca: null, preco_custo: 1, preco1: null, preco2: null, preco3: null, visivel_app: true, ativo: true, ...x });
const geral = (folha: unknown[][], atuais: ArtigoBase[] = [a({})]) => planoGeral(lerListaArtigos(folha, "geral").linhas, atuais, t);
const forn = (folha: unknown[][], precos: Parameters<typeof planoFornecedor>[2] = [], familia: string | null = null, criar = true) =>
  planoFornecedor(lerListaArtigos(folha, "fornecedor").linhas, [{ referencia: "R1" }, { referencia: "R2" }], precos, t, familia, criar);

test("números: vírgula, ponto, milhares e texto inválido", () => {
  expect(["1,5", "1.5", "1.234,56", "1,234.56", "12 €", "", "abc", 2].map(lerNumero)).toEqual([1.5, 1.5, 1234.56, 1234.56, 12, null, undefined, 2]);
});

test("cabeçalhos: encontra-os depois de um título e queixa-se quando faltam", () => {
  expect(lerListaArtigos([["Lista"], [], ["Ref.", "Descrição"], ["R1", "Fio"]], "geral").linhas).toEqual([{ linha: 4, referencia: "R1", designacao: "Fio" }]);
  expect(lerListaArtigos([["Ref", "Descrição"], ["R1", "Fio"]], "fornecedor").erro).toMatch(/Preço/);
  expect(lerListaArtigos([["a", "b"]], "geral").erro).toMatch(/Referência/);
});

test("lista geral: célula vazia não apaga, família por código ou nome, repetidos e inválidos ficam de fora", () => {
  const p = geral([["Referência", "Designação", "Família", "Unidade", "Preço de custo", "Estado"],
    ["r1", "", "", "", "", "Inativo"], ["N1", "Novo", "cabos", "UN", "2,5", ""], ["N1", "Outra vez", "", "", "", ""], ["N2", "", "", "", "", ""], ["N3", "X", "", "", "-1", ""], ["N4", "X", "", "kg", "", ""]]);
  expect(p.alterados).toEqual([a({ ativo: false })]);
  expect(p.novos).toEqual([a({ referencia: "N1", designacao: "Novo", unidade: "un", preco_custo: 2.5 })]);
  expect(p.erros.map((e) => e.linha)).toEqual([4, 5, 6, 7]);
  expect(geral([["Referência", "Preço de custo"], ["R1", 1]]).iguais).toBe(1);
});

test("lista do fornecedor: novo, atualizado, igual e sem preço", () => {
  const cab = ["Referência H2P", "Referência do fornecedor", "Designação", "Família", "Preço", "Desconto %"];
  const precos = [{ referencia: "R1", referencia_fornecedor: "F1", preco: 10, desconto_pct: 5 }];
  const p = forn([cab, ["", "f1", "", "", 11, ""], ["R2", "", "", "", 3, ""], ["N1", "F9", "Novo", "AP", 7, 10], ["N2", "", "Sem preço", "AP", "", ""]], precos);
  expect(p.alterados).toEqual([{ referencia: "R1", referencia_fornecedor: "f1", preco: 11, desconto_pct: 5, mudou_preco: true }]);
  expect(p.novos.map((x) => x.referencia)).toEqual(["R2", "N1"]);
  expect(p.artigos.map((x) => [x.referencia, x.familia_codigo])).toEqual([["N1", "AP"]]);
  expect(p.semPreco).toBe(1);
  expect(forn([cab, ["R1", "F1", "", "", 10, 5]], precos).iguais).toBe(1);
});

test("lista do fornecedor: família em falta, sem permissão para criar e referências ambíguas", () => {
  const cab = ["Referência H2P", "Referência do fornecedor", "Designação", "Preço"];
  expect(forn([cab, ["N1", "", "Novo", 1]]).erros[0].erro).toMatch(/sem família/);
  expect(forn([cab, ["N1", "", "Novo", 1]], [], "CA").artigos[0].familia_codigo).toBe("CA");
  expect(forn([cab, ["N1", "", "Novo", 1]], [], "CA", false).erros[0].erro).toMatch(/permissão/);
  expect(forn([cab, ["", "R2", "", 1]]).erros[0].erro).toMatch(/já é de outro artigo/);
  const dois = ["R1", "R2"].map((referencia) => ({ referencia, referencia_fornecedor: "F1", preco: 1, desconto_pct: 0 }));
  expect(forn([cab, ["", "F1", "", 2]], dois).erros[0].erro).toMatch(/mais do que um artigo/);
  expect(forn([cab, ["XX", "F1", "", 2]], [dois[0]]).erros[0].erro).toMatch(/já está no artigo R1/);
});
