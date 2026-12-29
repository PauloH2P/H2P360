import { strFromU8, unzipSync } from "fflate";
import type { Celula, Folha } from "./mqt";
import { lerXls } from "./xls";

// Leitura de um Excel para o mapa de quantidades: valor guardado e texto como aparece na célula (o código "4.10" pode estar guardado como 4,1).

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const semEntidades = (s: string) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, h, n) => (n ? ENT[n] ?? m : String.fromCodePoint(d ? Number(d) : parseInt(h, 16))))
  .replace(/_x([0-9A-F]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
export const atributo = (tag: string, nome: string) => new RegExp(`\\s${nome}="([^"]*)"`).exec(tag)?.[1];
export const colunaNumero = (ref: string) => { let n = 0; for (const c of ref) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n; };

/** Texto de <si> ou <is>, sem as notas fonéticas. */
const textoRico = (x: string) => [...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((m) => semEntidades(m[1] ?? "")).join("");

/** Texto de um número com o formato da célula. Só os casos que importam para códigos: geral, casas fixas e zeros à esquerda. */
export function numeroVisivel(v: number, formato: string): string {
  const f = formato.split(";")[0].replace(/"[^"]*"|\\.|_.|\*./g, "").trim();
  const m = /^[#,]*?(0+)(?:\.(0+))?$/.exec(f);
  if (!m) return String(Number(v.toPrecision(11))).replace(".", ",");
  const [int, dec] = Math.abs(v).toFixed(m[2]?.length ?? 0).split(".");
  return `${v < 0 ? "-" : ""}${int.padStart(m[1].length, "0")}${dec ? `,${dec}` : ""}`;
}
export const FORMATOS: Record<number, string> = { 0: "General", 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 49: "@" };

const MAX_XML = 60 * 1024 * 1024;
/** Abre o ZIP do .xlsx, com um limite ao tamanho descomprimido de cada parte. */
export const abrirZip = (dados: Uint8Array, quais: (nome: string) => boolean = () => true) =>
  unzipSync(dados, { filter: (f) => { if (!quais(f.name)) return false; if (f.originalSize > MAX_XML) throw new Error("Excel demasiado grande"); return true; } });

/** Folhas do livro, com o caminho do XML de cada uma. */
export function folhasDoLivro(z: Record<string, Uint8Array>): { nome: string; caminho: string }[] {
  const wb = strFromU8(z["xl/workbook.xml"]), rels = strFromU8(z["xl/_rels/workbook.xml.rels"]);
  const alvo = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => [atributo(m[0], "Id"), atributo(m[0], "Target") ?? ""]));
  return [...wb.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)].map((m) => {
    const t = alvo.get(atributo(m[0], "\\w+:id")) ?? "";
    return { nome: semEntidades(atributo(m[0], "name") ?? ""), caminho: t.startsWith("/") ? t.slice(1) : `xl/${t}` };
  }).filter((f) => z[f.caminho]);
}

function lerXlsx(dados: Uint8Array): Folha[] {
  const z = abrirZip(dados, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  const sst = z["xl/sharedStrings.xml"] ? [...strFromU8(z["xl/sharedStrings.xml"]).matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textoRico(m[1] ?? "")) : [];
  const est = z["xl/styles.xml"] ? strFromU8(z["xl/styles.xml"]) : "";
  const proprios = new Map([...est.matchAll(/<numFmt\b[^>]*>/g)].map((m) => [Number(atributo(m[0], "numFmtId")), semEntidades(atributo(m[0], "formatCode") ?? "")]));
  const xfs = [...(/<cellXfs\b[\s\S]*?<\/cellXfs>/.exec(est)?.[0] ?? "").matchAll(/<xf\b[^>]*>/g)].map((m) => { const n = Number(atributo(m[0], "numFmtId") ?? 0); return proprios.get(n) ?? FORMATOS[n] ?? "General"; });
  return folhasDoLivro(z).map(({ nome, caminho }) => {
    const linhas: (Celula | undefined)[][] = [];
    for (const r of strFromU8(z[caminho]).matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const n = Number(atributo(r[1], "r") ?? linhas.length + 1) - 1;
      if (n > 200_000) break;
      const l: (Celula | undefined)[] = [];
      for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const i = colunaNumero(atributo(c[1], "r") ?? "") - 1;
        if (i < 0 || i > 60 || !c[2]) continue;
        const t = atributo(c[1], "t"), v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(c[2])?.[1];
        if (t === "inlineStr" || t === "s" || t === "str") {
          const s = t === "inlineStr" ? textoRico(c[2]) : t === "s" ? sst[Number(v)] ?? "" : semEntidades(v ?? "");
          if (s) l[i] = { v: s, t: s };
        } else if (v !== undefined && t !== "e" && t !== "b") {
          const x = Number(v);
          if (Number.isFinite(x)) l[i] = { v: x, t: numeroVisivel(x, xfs[Number(atributo(c[1], "s") ?? 0)] ?? "General") };
        }
      }
      linhas[n] = l;
    }
    // sem buracos: slice e find saltam-nos de maneiras diferentes
    return { nome, linhas: Array.from(linhas, (l) => l ?? []) };
  });
}

/** Lê um .xlsx, .xlsm ou .xls antigo (Excel 97 a 2003). */
export function lerLivro(dados: Uint8Array): Folha[] {
  if (dados[0] === 0x50 && dados[1] === 0x4b) return lerXlsx(dados);
  if (dados[0] === 0xd0 && dados[1] === 0xcf) return lerXls(dados);
  throw new Error("Não é um Excel");
}
