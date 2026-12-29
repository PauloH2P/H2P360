import { FORMATOS, numeroVisivel } from "./livro";
import type { Celula, Folha } from "./mqt";

// Leitor mínimo de .xls (BIFF8, Excel 97 a 2003): só texto, números e resultados de fórmulas, que é o que o mapa de quantidades precisa.
// Muitos clientes ainda enviam o mapa neste formato.

/** Extrai o "ficheiro" Workbook de dentro do contentor OLE. */
function fluxoWorkbook(d: Uint8Array): Uint8Array {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const setor = 1 << v.getUint16(30, true), mini = 1 << v.getUint16(32, true), porSetor = setor / 4;
  const pos = (s: number) => (s + 1) * setor;
  const maxSetores = Math.ceil(d.length / setor);
  const difat: number[] = [];
  for (let i = 0; i < 109; i++) difat.push(v.getUint32(76 + i * 4, true));
  for (let s = v.getUint32(68, true), n = 0; s < 0xfffffffa && n < maxSetores; n++) {
    for (let i = 0; i < porSetor - 1; i++) difat.push(v.getUint32(pos(s) + i * 4, true));
    s = v.getUint32(pos(s) + setor - 4, true);
  }
  const fat: number[] = [];
  for (const s of difat) if (s < 0xfffffffa) for (let i = 0; i < porSetor; i++) fat.push(pos(s) + i * 4 + 4 <= d.length ? v.getUint32(pos(s) + i * 4, true) : 0xffffffff);
  const cadeia = (inicio: number): Uint8Array => {
    const partes: Uint8Array[] = [];
    for (let s = inicio; s < 0xfffffffa && partes.length <= maxSetores; s = fat[s] ?? 0xffffffff) partes.push(d.subarray(pos(s), pos(s) + setor));
    return juntar(partes);
  };
  const dir = cadeia(v.getUint32(48, true)), dv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  let raiz = -1, livro: { inicio: number; tamanho: number } | null = null;
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const nome = utf16(dir, p, Math.max(0, dv.getUint16(p + 64, true) / 2 - 1)), tipo = dir[p + 66];
    if (tipo === 5) raiz = dv.getUint32(p + 116, true);
    if (tipo === 2 && /^(workbook|book)$/i.test(nome)) livro = { inicio: dv.getUint32(p + 116, true), tamanho: dv.getUint32(p + 120, true) };
  }
  if (!livro) throw new Error("Excel sem livro");
  if (livro.tamanho >= v.getUint32(56, true)) return cadeia(livro.inicio).subarray(0, livro.tamanho);
  // livros muito pequenos ficam nos mini-setores
  const mf = cadeia(v.getUint32(60, true)), mv = new DataView(mf.buffer, mf.byteOffset, mf.byteLength), cont = cadeia(raiz), partes: Uint8Array[] = [];
  for (let s = livro.inicio; s < 0xfffffffa && partes.length * mini < livro.tamanho; s = s * 4 + 4 <= mf.length ? mv.getUint32(s * 4, true) : 0xffffffff) partes.push(cont.subarray(s * mini, (s + 1) * mini));
  return juntar(partes).subarray(0, livro.tamanho);
}

function juntar(l: Uint8Array[]): Uint8Array {
  const r = new Uint8Array(l.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of l) { r.set(x, p); p += x.length; }
  return r;
}
const utf16 = (d: Uint8Array, p: number, n: number) => { let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(d[p + i * 2] | (d[p + i * 2 + 1] << 8)); return s; };
const latin1 = (d: Uint8Array, p: number, n: number) => { let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(d[p + i]); return s; };

type Registo = { tipo: number; d: Uint8Array };
function* registos(w: Uint8Array, inicio = 0): Generator<Registo> {
  for (let p = inicio; p + 4 <= w.length;) {
    const tipo = w[p] | (w[p + 1] << 8), n = w[p + 2] | (w[p + 3] << 8);
    yield { tipo, d: w.subarray(p + 4, p + 4 + n) };
    p += 4 + n;
  }
}

/** Tabela de textos. Um texto pode continuar no registo seguinte, que recomeça com um byte a dizer se são 1 ou 2 bytes por letra. */
function textos(blocos: Uint8Array[]): string[] {
  const total = new DataView(blocos[0].buffer, blocos[0].byteOffset).getUint32(4, true);
  const r: string[] = [];
  let b = 0, p = 8;
  const passar = () => { while (b < blocos.length && p >= blocos[b].length) { p -= blocos[b].length; b++; } };
  const byte = () => { passar(); if (b >= blocos.length) throw new Error("Excel cortado"); return blocos[b][p++]; };
  while (r.length < total) {
    passar();
    if (b >= blocos.length) break;
    const n = byte() | (byte() << 8);
    let op = byte();
    const rico = op & 8 ? byte() | (byte() << 8) : 0;
    const ext = op & 4 ? byte() | (byte() << 8) | (byte() << 16) | (byte() << 24) : 0;
    let s = "", falta = n;
    while (falta > 0) {
      if (p >= blocos[b].length) { b++; p = 0; if (b >= blocos.length) return r; op = blocos[b][p++]; }
      const larg = op & 1 ? 2 : 1, k = Math.min(falta, Math.floor((blocos[b].length - p) / larg));
      if (k <= 0) { p = blocos[b].length; continue; }
      s += larg === 2 ? utf16(blocos[b], p, k) : latin1(blocos[b], p, k);
      p += k * larg; falta -= k;
    }
    r.push(s);
    p += rico * 4 + ext;
  }
  return r;
}

/** Texto com o tamanho em 2 bytes e a indicação de 1 ou 2 bytes por letra. */
const textoBiff = (d: Uint8Array, p: number) => { const n = d[p] | (d[p + 1] << 8); return d[p + 2] & 1 ? utf16(d, p + 3, n) : latin1(d, p + 3, n); };
const rk = (n: number) => {
  let x: number;
  if (n & 2) x = n >> 2;
  else { const b = new DataView(new ArrayBuffer(8)); b.setInt32(4, n & ~3, true); x = b.getFloat64(0, true); }
  return n & 1 ? x / 100 : x;
};

export function lerXls(dados: Uint8Array): Folha[] {
  const w = fluxoWorkbook(dados);
  const folhas: { nome: string; pos: number }[] = [], formatos = new Map<number, string>(), xf: number[] = [];
  let sst: Uint8Array[] = [], naSst = false;
  for (const { tipo, d } of registos(w)) {
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
    if (tipo === 0x3c && naSst) { sst.push(d); continue; }
    naSst = false;
    if (tipo === 0x809 && v.getUint16(0, true) !== 0x600) throw new Error("Excel anterior a 97");
    if (tipo === 0x2f) throw new Error("Excel protegido com password");
    if (tipo === 0x85 && d[5] === 0) folhas.push({ pos: v.getUint32(0, true), nome: d[7] & 1 ? utf16(d, 8, d[6]) : latin1(d, 8, d[6]) });
    else if (tipo === 0xfc) { sst = [d]; naSst = true; }
    else if (tipo === 0x41e) formatos.set(v.getUint16(0, true), textoBiff(d, 2));
    else if (tipo === 0xe0) xf.push(v.getUint16(2, true));
    else if (tipo === 0x0a) break;
  }
  const t = sst.length ? textos(sst) : [];
  const formato = (i: number) => formatos.get(xf[i]) ?? FORMATOS[xf[i]] ?? "General";
  return folhas.map(({ nome, pos }) => {
    const linhas: (Celula | undefined)[][] = [];
    const por = (r: number, c: number, x: Celula | null) => { if (x && c <= 60 && x.t !== "") (linhas[r] ??= [])[c] = x; };
    const num = (x: number, f: number): Celula => ({ v: x, t: numeroVisivel(x, formato(f)) });
    let formula: [number, number] | null = null;
    for (const { tipo, d } of registos(w, pos)) {
      if (tipo === 0x0a) break;
      if (d.length < 6) continue;
      const v = new DataView(d.buffer, d.byteOffset, d.byteLength), r = v.getUint16(0, true), c = v.getUint16(2, true), f = v.getUint16(4, true);
      if (tipo === 0xfd) { const s = t[v.getUint32(6, true)] ?? ""; por(r, c, { v: s, t: s }); }
      else if (tipo === 0x204) { const s = textoBiff(d, 6); por(r, c, { v: s, t: s }); }
      else if (tipo === 0x203) por(r, c, num(v.getFloat64(6, true), f));
      else if (tipo === 0x27e) por(r, c, num(rk(v.getInt32(6, true)), f));
      else if (tipo === 0xbd) for (let k = 0; 4 + k * 6 + 6 <= d.length - 2; k++) por(r, c + k, num(rk(v.getInt32(6 + k * 6, true)), v.getUint16(4 + k * 6, true)));
      else if (tipo === 0x06) {
        // resultado da fórmula: número, ou texto no registo STRING que vem a seguir
        if (v.getUint16(12, true) !== 0xffff) por(r, c, num(v.getFloat64(6, true), f)); else formula = d[6] === 0 ? [r, c] : null;
      } else if (tipo === 0x207 && formula) { const s = textoBiff(d, 0); por(formula[0], formula[1], { v: s, t: s }); formula = null; }
    }
    return { nome, linhas: Array.from(linhas, (l) => l ?? []) };
  });
}
