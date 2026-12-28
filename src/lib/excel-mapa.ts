import "server-only";
import { larguraNumaPagina } from "@/lib/excel-impressao";
import type { LinhaMapa, Mapa, PropostaMapa } from "@/lib/dados/mapas";

// Excel do mapa comparativo com a disposição do modelo tipo da H2P (folhas MC_ e MC_MO), com fórmulas.

type Celula = Record<string, unknown> | null;
const EURO = '#,##0.00 "€"';
const VERDE = "#A9D08E", CINZA = "#F2F2F2", CLARO = "#E2EFDA";
const PARES_MINIMOS = 8;
const PRIMEIRA = 9;

/** 1 → A, 27 → AA */
export function letra(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

/** O modelo da mão de obra serve os mapas de mão de obra e a família MO. */
export const eMapaMO = (m: { tipo: string; familia: string }) => m.tipo === "mao_obra" || m.familia === "MO";
export const nomeExcelMapa = (m: { obra: string; tipo: string; familia: string }) =>
  `MC_${m.obra}_${m.familia === "MO" ? "MO" : m.tipo === "mao_obra" ? `MO_${m.familia}` : m.familia}`;

const cent = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export async function excelMapa(m: Mapa, linhas: readonly LinhaMapa[], propostas: readonly PropostaMapa[]): Promise<Buffer> {
  const { default: escrever } = await import("write-excel-file/node");
  const mo = eMapaMO(m);
  const pares = Math.max(PARES_MINIMOS, propostas.length);
  const colunas = 12 + pares * 2; // A vazia, B a L do orçamento, e duas por fornecedor
  const ultima = PRIMEIRA + Math.max(linhas.length, 1) - 1;
  const borda = { borderStyle: "thin", borderColor: "#7F7F7F" };
  const cab = (value: string | null, x: object = {}): Celula => ({ ...(value === null ? {} : { value, type: String }), fontWeight: "bold", align: "center", alignVertical: "center", wrap: true, fontSize: 10, ...borda, ...x });
  const formula = (f: string, value: number | null, x: object = {}): Celula => ({ formula: f, type: Number, ...(value === null ? {} : { value }), format: EURO, fontSize: 10, ...borda, ...x });
  const valor = (v: number | null | undefined, x: object = {}): Celula => (v === null || v === undefined ? { ...borda, ...x } : { value: v, type: Number, format: EURO, fontSize: 10, ...borda, ...x });
  const texto = (v: string | null, x: object = {}): Celula => (v ? { value: v, type: String, wrap: true, alignVertical: "center", fontSize: 10, ...borda, ...x } : { ...borda, ...x });
  const linha = (): Celula[] => Array.from({ length: colunas }, () => null);
  const por = (l: Celula[], coluna: number, c: Celula) => { l[coluna - 1] = c; };
  const largo = (l: Celula[], coluna: number, n: number, c: Celula) => por(l, coluna, { ...c, columnSpan: n });

  const l2 = linha(), l3 = linha(), l4 = linha(), l5 = linha(), l6 = linha(), l7 = linha(), l8 = linha();
  por(l2, 2, cab("DETALHES EMPREITADA", { columnSpan: 2, rowSpan: 2 }));
  largo(l2, 4, 5, cab("REFERÊNCIA OBRA / DENOMINAÇÃO", { fontWeight: "normal" }));
  largo(l2, 9, 2, cab("ESPECIALIDADE", { fontWeight: "normal" }));
  largo(l3, 4, 2, cab(m.obra, { fontSize: 11, backgroundColor: CINZA }));
  largo(l3, 6, 3, cab(m.obra_nome, { fontSize: 11, backgroundColor: CINZA }));
  largo(l3, 9, 2, cab(m.familia, { fontSize: 11, backgroundColor: CINZA }));
  largo(l4, 2, 9, cab("ORÇAMENTOS")); largo(l4, 11, colunas - 10, cab("COMPRAS"));

  ["ARTIGO", "DESCRIÇÃO", "UN", "QT", "FAM."].forEach((t, i) => por(l5, i + 2, cab(t, { rowSpan: 2 })));
  const que = mo ? "Mão de Obra" : "Material";
  largo(l5, 7, 2, cab(`VENDA (${que})`)); largo(l5, 9, 2, cab(`SECO (${que})`)); largo(l5, 11, 2, cab("Seco Objectivo"));
  largo(l5, 13, pares * 2, cab("Fornecedores | Subempreiteiros"));
  [["P. UN.", 7], ["P. TOTAL", 8], ["P.UN.", 9], ["P.TOTAL", 10], ["P. Unit.", 11], ["P. Total", 12]].forEach(([t, c]) => por(l6, c as number, cab(t as string)));

  const soma = (f: (l: LinhaMapa) => number) => cent(linhas.reduce((t, l) => t + cent(l.quantidade * f(l)), 0));
  const subtotal = (coluna: number, v: number, x: object = {}) => formula(`SUBTOTAL(109,${letra(coluna)}${PRIMEIRA}:${letra(coluna)}${ultima})`, v, { fontWeight: "bold", ...x });
  const fator = 1 - m.objetivo_pct / 100;
  por(l7, 8, subtotal(8, soma((l) => l.venda_unit), { backgroundColor: CLARO }));
  por(l7, 10, subtotal(10, soma((l) => l.seco_unit), { backgroundColor: CLARO }));
  por(l7, 11, { value: m.objetivo_pct / 100, type: Number, format: "0%", fontWeight: "bold", align: "center", backgroundColor: "#FFFF00", fontSize: 10, ...borda });
  por(l7, 12, subtotal(12, soma((l) => l.seco_unit * fator), { backgroundColor: CLARO }));
  for (let i = 0; i < pares; i++) {
    const p = propostas[i], c = 13 + i * 2;
    largo(l6, c, 2, cab(p?.fornecedor ?? null, p && p.id === m.proposta_id ? { backgroundColor: VERDE } : {}));
    // Proposta só com valor global: o total é esse valor, porque não há preços por linha.
    por(l7, c, { ...borda });
    por(l7, c + 1, p && p.valor !== null ? valor(p.valor, { fontWeight: "bold", backgroundColor: CLARO })
      : subtotal(c + 1, p ? soma((l) => p.precos[l.id] ?? 0) : 0, { backgroundColor: CLARO }));
  }

  const corpo = linhas.map((x, i) => {
    const r = PRIMEIRA + i, l = linha();
    por(l, 2, texto(x.artigo, { align: "center" })); por(l, 3, texto(x.descricao)); por(l, 4, texto(x.unidade, { align: "center" }));
    por(l, 5, { value: x.quantidade, type: Number, align: "center", alignVertical: "center", fontSize: 10, ...borda }); por(l, 6, texto(m.familia, { align: "center" }));
    por(l, 7, valor(x.venda_unit)); por(l, 8, formula(`IFERROR(G${r}*E${r},"")`, cent(x.venda_unit * x.quantidade), { backgroundColor: CLARO }));
    por(l, 9, valor(x.seco_unit)); por(l, 10, formula(`IFERROR(I${r}*E${r},"")`, cent(x.seco_unit * x.quantidade), { backgroundColor: CLARO }));
    por(l, 11, formula(`IFERROR(IF(E${r}<>"",I${r}*(1-$K$7),""),"")`, x.seco_unit * fator));
    por(l, 12, formula(`IFERROR(K${r}*E${r},"")`, cent(x.seco_unit * fator * x.quantidade), { backgroundColor: CLARO }));
    for (let k = 0; k < pares; k++) {
      const c = 13 + k * 2, preco = propostas[k]?.precos[x.id];
      por(l, c, valor(preco));
      por(l, c + 1, formula(`IFERROR(IF(${letra(c)}${r}<>"",${letra(c)}${r}*E${r},""),"")`, preco === undefined ? null : cent(preco * x.quantidade), { backgroundColor: CLARO }));
    }
    return l;
  });

  return escrever([linha(), l2, l3, l4, l5, l6, l7, l8, ...corpo] as never, {
    sheet: mo ? "MC_MO" : "MC_",
    columns: [2.3, 10, 55, 6, 9, 7, 11, 14, 11, 14, 11, 14, ...Array.from({ length: pares }, () => [11, 14]).flat()].map((width) => ({ width })),
    stickyRowsCount: 8, stickyColumnsCount: 3, orientation: "landscape", showGridLines: false,
    autoFilter: { from: { row: 8, column: 2 }, to: { row: ultima, column: colunas } },
  } as never, { features: [larguraNumaPagina] }).toBuffer();
}
