import { expressao } from "./expressao";
import { familiaDe, l1 } from "./familias";

// Mapa de quantidades do cliente (MQT) → linhas da folha Orç_SECOS. Mesmas regras da skill "orcamento-h2p" (mqt_para_orc.ps1).
// Nunca se inventa: o que o mapa não traz fica vazio e assinalado.

/** Célula de uma folha: valor guardado e texto como o Excel o mostra. */
export type Celula = { v: string | number; t: string };
export type Folha = { nome: string; linhas: readonly (readonly (Celula | undefined)[])[] };

export type LinhaMqt = { codigo: string; descricao: string; un: string; quant: number | null; familia: string };
export type Mqt = { folha: string; linhas: LinhaMqt[] };

const UNIDADES: Record<string, string> = {
  m: "MT", mt: "MT", ml: "ML", un: "UN", uni: "UN", und: "UN", vg: "VG", cj: "CJ", conj: "CJ", kg: "KG", l: "LT", lt: "LT", h: "HO", hr: "HO",
};
const TITULO = {
  codigo: /^(C.digo|Artigo|Art\.?|Ref\.?|Item|N\.?\s?[º°o]\.?|N\.?\s?[º°o]\.?\s*(do|de)\s+artigo)$/i,
  descricao: /^(Descri|Designa)/i,
  un: /^(Unid|Unit$|Un\.?$|Uni\.?$)/i,
  quant: /^(Qtd|Quant|Qt\.|Ctd|Cant)/i,
};
const NOME_FOLHA = /MQT|MTQ|Mapa|Quant|Medi/i;
const MAIUSCULA = "A-ZÇÃÕÁÉÍÓÚÂÊ";
const SUBGRUPO = expressao(String.raw`^(Tubagem|Condutores e Cabos El.tricos|Caixas|Aparelhagem de Manobra|Aparelhagem|Aparelhos de Ilumina..o|Equipamentos KNX a Instalar nos Quadros El.tricos|Equipamentos|Blocos Aut.nomos|Caminhos de Cabos|Tomadas)\b\s*`);

/** "4." → "4"; "08.1.2" → "8.1.2". */
export const codigoNormal = (c: string) => c.replace(/\.+$/, "").split(".").map((p) => p.replace(/^0+(?=\d)/, "")).join(".");

type Colunas = { linha: number; codigo: number; descricao: number; un: number; quant: number };

function acharColunas(f: Folha): Colunas | null {
  for (let r = 0; r < Math.min(40, f.linhas.length); r++) {
    let codigo = -1, descricao = -1, un = -1, quant = -1, item = -1, artigo = -1;
    for (let c = 0; c < 20; c++) {
      const t = (f.linhas[r]?.[c]?.t ?? "").trim();
      if (!t) continue;
      if (/^item$/i.test(t)) item = c;
      if (/^artigo$/i.test(t)) artigo = c;
      if (TITULO.codigo.test(t)) codigo = c;
      else if (TITULO.descricao.test(t)) descricao = c;
      else if (TITULO.un.test(t)) un = c;
      else if (TITULO.quant.test(t)) quant = c;
    }
    // "Item | Artigo | Unid. | Quant.": o Item é o código e o Artigo a descrição
    if (descricao < 0 && item >= 0 && artigo >= 0) { codigo = item; descricao = artigo; }
    if (descricao >= 0 && un >= 0 && quant >= 0) return { linha: r, codigo, descricao, un, quant };
  }
  return null;
}

/** A folha do mapa: a que tiver nome de mapa, senão a primeira; se essa não tiver os títulos das colunas, a primeira que os tenha. */
function escolherFolha(folhas: readonly Folha[]): { f: Folha; c: Colunas } | null {
  const ordem = [...folhas].sort((a, b) => Number(NOME_FOLHA.test(b.nome)) - Number(NOME_FOLHA.test(a.nome)));
  for (const f of ordem) { const c = acharColunas(f); if (c) return { f, c }; }
  return null;
}

export const temMapa = (folhas: readonly Folha[]) => !!escolherFolha(folhas);

/** Lê o mapa e dá uma sigla a cada artigo. Null se nenhuma folha tiver as colunas Descrição, Unidade e Quantidade. */
export function lerMqt(folhas: readonly Folha[], topoInicial = ""): Mqt | null {
  const e = escolherFolha(folhas);
  if (!e) return null;
  const { f, c } = e;
  const linhas: LinhaMqt[] = [];
  for (const l of f.linhas.slice(c.linha + 1)) {
    const codigo = c.codigo >= 0 ? (l?.[c.codigo]?.t ?? "").trim() : "";
    const descricao = String(l?.[c.descricao]?.v ?? "").replace(/\r\n?/g, "\n").trim();
    if (!codigo && !descricao) continue;
    const q = l?.[c.quant]?.v;
    linhas.push({ codigo, descricao, un: (l?.[c.un]?.t ?? "").trim(), quant: typeof q === "number" ? q : null, familia: "" });
  }
  reconstruirCodigos(linhas);
  classificar(linhas, topoInicial);
  for (const x of linhas) if (!x.un) x.quant = null;
  return { folha: f.nome, linhas };
}

/** Código guardado como número: "4,1" pode ser 4.1 ou 4.10. Decide-se pela linha seguinte do mesmo capítulo. */
function reconstruirCodigos(linhas: LinhaMqt[]) {
  linhas.forEach((x, i) => {
    const m = /^(\d+),(\d+)$/.exec(x.codigo);
    if (!m) return;
    const p = linhas.slice(i + 1).find((y) => /^\d+\.\d+/.test(y.codigo))?.codigo.split(".");
    x.codigo = p && p[0] === m[1] && (p[1].startsWith(m[2]) || m[2].replace(/0+$/, "") === p[1]) ? `${p[0]}.${p[1]}` : `${m[1]}.${m[2]}`;
  });
}

function classificar(linhas: LinhaMqt[], topoInicial: string) {
  const titulos = new Map<string, string>();
  const titulo = (c: string, d: string) => titulos.set(c.toUpperCase(), d);
  for (const x of linhas) if (!x.un && x.codigo) titulo(codigoNormal(x.codigo), x.descricao);
  // Só se usa a numeração escrita num título se houver artigos com esse número
  const prefixos = new Set<string>();
  for (const x of linhas) if (x.un && x.codigo) {
    const p = codigoNormal(x.codigo).split(".");
    for (let n = p.length - 1; n > 0; n--) prefixos.add(p.slice(0, n).join("."));
  }
  let capitulo = "";
  /** Capítulo ou secção com o número só no texto: "16. INFRAESTRUTURA DE ELETRICIDADE", "16.01 QUADROS ELÉTRICOS". */
  const tituloNumerado = (descricao: string, codigo: string): boolean => {
    const m = new RegExp(String.raw`^0*(\d{1,3}(?:\.\d{1,3}){0,3})\.?\s+([${MAIUSCULA}]{3,}.*)$`).exec(l1(descricao).trim());
    if (!m) return false;
    let num = codigoNormal(m[1]);
    if (codigo && num === codigo) return false;
    const p = num.split(".");
    if (p.length === 1) { if (!prefixos.has(num)) return false; capitulo = num; }
    else if (capitulo && p[0] !== capitulo) {
      // "18.01 SISTEMA DE DETEÇÃO" dentro do capítulo 19 é uma gralha do mapa, se houver artigos 19.01.x
      const alt = [capitulo, ...p.slice(1)].join(".");
      if (prefixos.has(alt)) num = alt;
    }
    if (!prefixos.has(num)) return false;
    titulo(num, m[2].trim());
    return true;
  };

  // Mapas com muitos artigos sem código: herdam o último código e o subgrupo ("Tubagem", "Caixas"…)
  const herdar = linhas.filter((x) => x.un && !x.codigo).length >= 10;
  let ultimo = "", grupo = "", topo = topoInicial;
  for (const x of linhas) {
    const linha1 = l1(x.descricao);
    if (!x.un) {
      if (x.codigo) {
        ultimo = codigoNormal(x.codigo); grupo = "";
        titulo(ultimo, x.descricao);
        if (/^[A-Z]$/.test(ultimo)) topo = x.descricao;
        tituloNumerado(x.descricao, ultimo);
        continue;
      }
      const cap = /^0*(\d+)\s*-\s*\S/.exec(x.descricao);
      if (cap) { titulo(cap[1], x.descricao); topo = x.descricao; continue; }
      if (tituloNumerado(x.descricao, "")) continue;
      const letra = new RegExp(String.raw`^([A-Z])\.\s+[${MAIUSCULA}]`).exec(x.descricao);
      if (letra) { titulo(letra[1], x.descricao); topo = x.descricao; continue; }
      if (new RegExp(String.raw`^[${MAIUSCULA}][${MAIUSCULA} ,\-/()]{9,}$`).test(linha1)) topo = linha1;
      continue;
    }
    x.un = UNIDADES[x.un.toLowerCase().replace(/\.+$/, "")] ?? x.un.toUpperCase();
    let d1 = linha1.trim(), codigo = x.codigo ? codigoNormal(x.codigo) : "";
    if (herdar) {
      if (x.codigo) { ultimo = codigo; grupo = ""; } else codigo = `${ultimo}.~`;
      const g = SUBGRUPO.exec(d1);
      if (g) { grupo = g[1]; d1 = d1.slice(g[0].length); }
      d1 = d1.replace(/^-?\s*(Tubo pl.stico|Tubo de pl.stico)\s+do tipo\s*:\s*/i, "")
        .replace(/^-?\s*Para montagem (encastrada|saliente|em calha de rodap.)\s*:?\s*/i, "").replace(/^[-\s]+/, "").trim();
    }
    const acima = grupo ? [grupo] : [];
    const p = codigo.split(".");
    for (let n = p.length - 1; n > 0; n--) { const h = titulos.get(p.slice(0, n).join(".").toUpperCase()); if (h !== undefined) acima.push(h); }
    x.familia = familiaDe(codigo, d1, x.un, acima, { titulos, topo });
    if (x.familia === "??" && !x.quant) x.familia = "OU";
  }
}

/** Junta o mapa de eletricidade e o de ITED, quando vêm em ficheiros separados com a numeração repetida. */
export const juntarIted = (ele: Mqt, ited: Mqt): LinhaMqt[] => [
  ...ele.linhas,
  { codigo: "ITED", descricao: "INFRAESTRUTURAS DE TELECOMUNICAÇÕES (ITED)", un: "", quant: null, familia: "" },
  ...ited.linhas.map((x) => ({ ...x, codigo: x.codigo && `ITED.${x.codigo}` })),
];

export type ResumoMqt = { linhas: number; artigos: number; familias: Record<string, number>; avisos: string[] };

const lista = (l: readonly LinhaMqt[], extra: (x: LinhaMqt) => string = () => "") => {
  const n = l.slice(0, 15).map((x) => `${x.codigo || l1(x.descricao).slice(0, 40)}${extra(x)}`).join(", ");
  return l.length > 15 ? `${n} e mais ${l.length - 15}` : n;
};
/** O que a pessoa tem de confirmar na folha. */
export function resumir(linhas: readonly LinhaMqt[]): ResumoMqt {
  const artigos = linhas.filter((x) => x.un);
  const familias: Record<string, number> = {};
  for (const x of artigos) familias[x.familia || "(sem sigla)"] = (familias[x.familia || "(sem sigla)"] ?? 0) + 1;
  const semSigla = artigos.filter((x) => x.familia === "??"), semQuant = artigos.filter((x) => !x.quant);
  const decimais = artigos.filter((x) => x.un === "UN" && x.quant !== null && x.quant % 1 !== 0);
  // um título "Fornecimento e montagem de…" tem artigos por baixo; um artigo sem unidade não
  const semUn = linhas.filter((x, i) => !x.un && /^\d+(\.\d+){2,}$/.test(x.codigo) && /^(Idem|Fornec)/i.test(x.descricao)
    && !(linhas[i + 1] && (linhas[i + 1].codigo.startsWith(`${x.codigo}.`) || !linhas[i + 1].codigo)));
  return {
    linhas: linhas.length, artigos: artigos.length, familias,
    avisos: [
      semSigla.length ? `Sem sigla, a escolher à mão («??»): ${lista(semSigla)}.` : "",
      semQuant.length ? `Sem quantidade no mapa: ${lista(semQuant)}.` : "",
      decimais.length ? `UN com quantidade decimal, talvez erro do mapa: ${lista(decimais, (x) => ` (${x.quant!.toLocaleString("pt-PT")})`)}.` : "",
      semUn.length ? `Parecem artigos mas não têm unidade: ${lista(semUn)}.` : "",
    ].filter(Boolean),
  };
}
