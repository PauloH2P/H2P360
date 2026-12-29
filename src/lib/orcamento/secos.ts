import { strFromU8, strToU8, zipSync } from "fflate";
import { abrirZip, atributo, colunaNumero, folhasDoLivro } from "./livro";
import type { LinhaMqt } from "./mqt";

// Escreve o mapa de quantidades na folha Orç_SECOS do nosso modelo. Mexe-se só no XML das células B a F (e na fórmula "Falta" da coluna A):
// tudo o resto do livro (FECHO, fórmulas, formatos, imagens, botões) fica byte a byte como estava. Uma biblioteca de Excel não o garante.

export class ErroSecos extends Error {}

const PRIMEIRA = 5;
/** Folga para acrescentos à mão, quando o mapa é maior do que o modelo. */
const FOLGA = 20;
const LIMITE_LINHAS = 20_000;

const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** "Falta" sem preço; "Falta MAT" com tempo mas sem preço de material, nas famílias que levam sempre material. */
const formulaFalta = (r: number) => `IF(AND(E${r}&gt;0,G${r}&lt;=0),"Falta",IF(AND(E${r}&gt;0,ISNUMBER(G${r}),R${r}&lt;=0,ISERROR(SEARCH("Dono de Obra",V${r})),OR(${
  ["CA", "TU", "CC", "AP", "TP", "SE", "CX", "ILN", "ILS"].map((f) => `F${r}="${f}"`).join(",")})),"Falta MAT",""))`;
/** A fórmula do modelo e as versões anteriores da equipa. Outro conteúdo na coluna A não se altera. */
const FALTA_PADRAO = /^IF\(AND\(E\d+&gt;0,G\d+&lt;=0\),"Falta",(""|IF\(AND\(.*"Falta MAT",""\))\)$/;

/** Soma `n` às linhas a partir de `de`, em referências desta folha. Não toca em textos nem em referências a outras folhas. */
function deslocar(formula: string, de: number, n: number): string {
  return formula.split(/("[^"]*")/).map((p, i) => (i % 2 ? p
    : p.replace(/((?:'[^']+'|[\p{L}\p{N}_.]+)!)?(\$?[A-Z]{1,3}\$?)(\d+)(?::(\$?[A-Z]{1,3}\$?)(\d+))?(?![\p{L}\p{N}_(])/gu, (m, folha, c1, l1, c2, l2, pos: number, tudo: string) => {
      if (folha || /[\p{L}\p{N}_$.]/u.test(tudo[pos - 1] ?? "")) return m;
      const s = (l: string) => (Number(l) >= de ? Number(l) + n : Number(l));
      return `${c1}${s(l1)}${c2 ? `:${c2}${s(l2)}` : ""}`;
    }))).join("");
}
const deslocarRef = (ref: string, de: number, n: number) => ref.replace(/(\$?[A-Z]{1,3}\$?)(\d+)/g, (m, c, l) => (Number(l) >= de ? `${c}${Number(l) + n}` : m));
const tagCom = (tag: string, nome: string, valor: string) => tag.replace(new RegExp(`(\\s${nome}=")[^"]*"`), (_, a) => `${a}${valor}"`);

type Celula = { attrs: string; corpo: string | null };
type Linha = { n: number; attrs: string; celulas: Map<string, Celula> };

function lerLinha(attrs: string, corpo: string): Linha {
  const celulas = new Map<string, Celula>();
  for (const c of corpo.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) celulas.set(/^[A-Z]+/.exec(atributo(c[1], "r") ?? "")![0], { attrs: c[1], corpo: c[2] ?? null });
  return { n: Number(atributo(attrs, "r")), attrs, celulas };
}
const escreverLinha = (l: Linha) => `<row${tagCom(l.attrs, "r", String(l.n))}>${[...l.celulas].sort(([a], [b]) => colunaNumero(a) - colunaNumero(b))
  .map(([col, c]) => { const a = tagCom(c.attrs, "r", `${col}${l.n}`); return c.corpo === null ? `<c${a}/>` : `<c${a}>${c.corpo}</c>`; }).join("")}</row>`;

const conteudo = (c: Celula | undefined) => { const f = c?.corpo && /<f\b/.test(c.corpo); return !!c?.corpo && !f && /<(v|t)\b[^>]*>[^<]/.test(c.corpo); };
const celula = (c: Celula | undefined, corpo: string | null, tipo?: string, s?: number): Celula => {
  let attrs = (c?.attrs ?? ' r="A1"').replace(/\st="[^"]*"/, "");
  if (s !== undefined) attrs = /\ss="/.test(attrs) ? tagCom(attrs, "s", String(s)) : `${attrs} s="${s}"`;
  return { attrs: tipo && corpo !== null ? `${attrs} t="${tipo}"` : attrs, corpo };
};
const texto = (t: string) => `<is><t xml:space="preserve">${xml(t)}</t></is>`;

export type Escrito = { dados: Uint8Array; de: number; ate: number; inseridas: number };

/** Preenche a Orç_SECOS. Recusa se a folha já tiver artigos: nunca se escreve por cima do trabalho de alguém. */
export function preencherSecos(livro: Uint8Array, linhas: readonly LinhaMqt[]): Escrito {
  if (!linhas.length) throw new ErroSecos("O mapa de quantidades não tem linhas.");
  if (linhas.length > LIMITE_LINHAS) throw new ErroSecos("O mapa de quantidades tem demasiadas linhas.");
  const z = abrirZip(livro);
  const folhas = z["xl/workbook.xml"] ? folhasDoLivro(z) : [];
  const alvo = folhas.find((f) => /^Or.*_SECOS$/i.test(f.nome));
  if (!alvo) throw new ErroSecos("O Excel de 02_Processo não tem a folha Orç_SECOS.");
  let s = strFromU8(z[alvo.caminho]);

  const ini = s.indexOf("<sheetData>"), fimDados = s.indexOf("</sheetData>");
  if (ini < 0 || fimDados < 0) throw new ErroSecos("Não consegui ler a folha Orç_SECOS.");
  const todas = [...s.slice(ini + 11, fimDados).matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)].map((m) => lerLinha(m[1], m[2] ?? ""));
  const h4 = todas.find((l) => l.n === 4)?.celulas.get("H")?.corpo ?? "";
  const ultima = Number(/H5:H(\d+)/.exec(h4)?.[1] ?? 0);
  if (!ultima) throw new ErroSecos("A folha Orç_SECOS não tem o total esperado na célula H4.");
  const artigos = todas.filter((l) => l.n >= PRIMEIRA && l.n <= ultima);
  const comDados = artigos.filter((l) => ["B", "C", "D", "E", "F"].some((c) => conteudo(l.celulas.get(c)))).at(-1)?.n ?? PRIMEIRA - 1;
  if (comDados > 6) throw new ErroSecos(`A folha Orç_SECOS já tem dados até à linha ${comDados}: não escrevi nada por cima.`);
  const de = comDados + 1, ate = de + linhas.length - 1;

  // Cada fórmula partilhada passa a fórmula própria: as linhas podem mudar de sítio sem depender da primeira do grupo
  const grupos = new Map<string, { n: number; col: number; f: string }>();
  for (const l of todas) for (const [col, c] of l.celulas) {
    const m = c.corpo && /<f\b([^>]*?)(\/>|>([\s\S]*?)<\/f>)/.exec(c.corpo);
    if (!m || atributo(m[1], "t") !== "shared") continue;
    const si = atributo(m[1], "si")!;
    if (m[3]) grupos.set(si, { n: l.n, col: colunaNumero(col), f: m[3] });
    const g = grupos.get(si);
    if (!g || g.col !== colunaNumero(col)) throw new ErroSecos("A folha Orç_SECOS tem fórmulas que não sei copiar.");
    c.corpo = c.corpo!.replace(m[0], `<f>${moverFormula(g.f, l.n - g.n)}</f>`);
  }

  // Mapa maior do que o modelo: linhas novas antes da última, iguais a ela, para os totais, o FECHO e o filtro as abrangerem
  const inseridas = ate > ultima ? ate - ultima + FOLGA : 0;
  const fim = ultima + inseridas;
  if (inseridas) {
    const molde = todas.find((l) => l.n === ultima);
    if (!molde) throw new ErroSecos("A folha Orç_SECOS não tem a última linha de fórmulas.");
    for (const l of todas) {
      for (const c of l.celulas.values()) if (c.corpo) c.corpo = c.corpo.replace(/(<f\b[^>]*>)([\s\S]*?)(<\/f>)/, (_, a, f, b) => a + deslocar(f, ultima, inseridas) + b);
      if (l.n >= ultima) l.n += inseridas;
    }
    const pos = todas.indexOf(molde);
    const novas = Array.from({ length: inseridas }, (_, i): Linha => {
      const n = ultima + i;
      return { n, attrs: molde.attrs, celulas: new Map([...molde.celulas].map(([col, c]) => [col, { attrs: c.attrs, corpo: c.corpo?.replace(/(<f\b[^>]*>)([\s\S]*?)(<\/f>)/, (_, a, f, b) => a + moverFormula(f, n - fim) + b) ?? null }])) };
    });
    todas.splice(pos, 0, ...novas);
    const cauda = s.slice(fimDados)
      .replace(/\s(ref|sqref)="([^"]*)"/g, (_, a, r) => ` ${a}="${deslocarRef(r, ultima, inseridas)}"`)
      .replace(/(<xm:sqref>)([^<]*)/g, (_, a, r) => a + deslocarRef(r, ultima, inseridas))
      .replace(/(<(?:formula\d?|formula)>)([^<]*)/g, (_, a, f) => a + deslocar(f, ultima, inseridas));
    s = s.slice(0, fimDados).replace(/(<dimension ref=")([^"]*)/, (_, a, r) => a + deslocarRef(r, ultima, inseridas)) + cauda;
    // referências das outras folhas e nomes definidos
    const nomeFolha = alvo.nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const fora = new RegExp(`((?:'${nomeFolha}'|${nomeFolha})!)(\\$?[A-Z]{1,3}\\$?\\d+(?::\\$?[A-Z]{1,3}\\$?\\d+)?)`, "g");
    for (const p of [...folhas.filter((f) => f !== alvo).map((f) => f.caminho), "xl/workbook.xml"]) {
      z[p] = strToU8(strFromU8(z[p]).replace(fora, (_, a, r) => a + deslocarRef(r, ultima, inseridas)));
    }
  }

  // Coluna B em formato de texto: "4.10" não pode virar 4,1 quando alguém a editar
  let est = strFromU8(z["xl/styles.xml"]);
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(est);
  if (!xfs) throw new ErroSecos("Não consegui ler os formatos do Excel.");
  const estilos = [...xfs[1].matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map((m) => m[0]);
  const emTexto = new Map<number, number>();
  const comoTexto = (i: number) => {
    let n = emTexto.get(i);
    if (n === undefined) {
      const x = (estilos[i] ?? estilos[0]).replace(/^<xf\b[^>]*?(?=\/?>)/, (t) => `${t.replace(/\s(numFmtId|applyNumberFormat)="[^"]*"/g, "")} numFmtId="49" applyNumberFormat="1"`);
      n = estilos.push(x) - 1;
      emTexto.set(i, n);
    }
    return n;
  };

  const porNumero = new Map(todas.map((l) => [l.n, l]));
  linhas.forEach((x, i) => {
    const l = porNumero.get(de + i);
    if (!l) throw new ErroSecos(`Falta a linha ${de + i} na folha Orç_SECOS.`);
    const c = l.celulas, por = (col: string, t: string) => c.set(col, celula(c.get(col), t ? texto(t) : null, "inlineStr"));
    c.set("B", celula(c.get("B"), x.codigo ? texto(x.codigo) : null, "inlineStr", comoTexto(Number(atributo(c.get("B")?.attrs ?? "", "s") ?? 0))));
    por("C", x.descricao); por("D", x.un); por("F", x.familia);
    c.set("E", celula(c.get("E"), x.un && x.quant !== null ? `<v>${x.quant}</v>` : null));
    // descrições de várias linhas: a altura volta a ser automática
    if (!/customHeight="1"/.test(l.attrs)) l.attrs = l.attrs.replace(/\sht="[^"]*"/, "");
  });
  for (const l of todas) {
    if (l.n < 6 || l.n > fim) continue;
    const a = l.celulas.get("A"), f = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(a?.corpo ?? "")?.[1];
    if (a?.corpo && !(f && FALTA_PADRAO.test(f))) continue;
    const x = linhas[l.n - de];
    l.celulas.set("A", celula(a, `<f>${formulaFalta(l.n)}</f><v>${l.n >= de && x?.un && x.quant && x.quant > 0 ? "Falta" : ""}</v>`, "str"));
  }

  const cabeca = s.slice(0, ini + 11), resto = s.slice(s.indexOf("</sheetData>"));
  z[alvo.caminho] = strToU8(cabeca + todas.map(escreverLinha).join("") + resto);
  est = est.replace(xfs[0], `<cellXfs count="${estilos.length}">${estilos.join("")}</cellXfs>`);
  z["xl/styles.xml"] = strToU8(est);
  // O Excel refaz a ordem de cálculo e recalcula tudo ao abrir
  delete z["xl/calcChain.xml"];
  z["xl/_rels/workbook.xml.rels"] = strToU8(strFromU8(z["xl/_rels/workbook.xml.rels"]).replace(/<Relationship\b[^>]*calcChain[^>]*>/, ""));
  z["[Content_Types].xml"] = strToU8(strFromU8(z["[Content_Types].xml"]).replace(/<Override\b[^>]*calcChain[^>]*>/, ""));
  const wb = strFromU8(z["xl/workbook.xml"]);
  z["xl/workbook.xml"] = strToU8(/<calcPr\b/.test(wb) ? wb.replace(/<calcPr\b([^>]*?)\/>/, (_, a) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"/>`) : wb.replace(/<\/definedNames>|<\/sheets>(?![\s\S]*<\/definedNames>)/, (m) => `${m}<calcPr fullCalcOnLoad="1"/>`));
  return { dados: zipSync(z, { level: 6 }), de, ate, inseridas };
}

/** Copia uma fórmula `n` linhas para baixo: mudam as linhas relativas, ficam as fixas ($) e as de textos. */
function moverFormula(formula: string, n: number): string {
  if (!n) return formula;
  return formula.split(/("[^"]*")/).map((p, i) => (i % 2 ? p : p.replace(/(?<![\p{L}\p{N}_.$])(\$?[A-Z]{1,3})(\d+)(?![\p{L}\p{N}_(])/gu, (_, c, l) => `${c}${Number(l) + n}`))).join("");
}
