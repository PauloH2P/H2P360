import { numeroCelula, type TipoMapa } from "./fluxo";

// Leitura do ficheiro COMPRAS.xlsx (folha com OBRA, ESPECIALIDADE, VENDA, SECO, OBJETIVO, COMPRA, DATA, OBS e FORNECEDOR).

export type LinhaHistorico = {
  linha: number; obra: string; obra_nome: string; familia: string; familia_nome: string; tipo: TipoMapa; venda: number | null; seco: number | null;
  objetivo: number | null; compra: number | null; data: string | null; fornecedor_texto: string | null; observacoes: string | null; anulado: boolean;
};
export type LeituraHistorico = { linhas: LinhaHistorico[]; obras: Map<string, string>; vazias: number; erros: string[] };

const semAcentos = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const compacto = (v: unknown) => semAcentos(v).replace(/[^A-Z0-9]/g, "");
const texto = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const euros = (v: unknown) => { const n = numeroCelula(v); return n === null ? null : Math.round(n * 100) / 100; };

function dataCelula(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const m = texto(v).match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** Devolve null se a folha não tiver os cabeçalhos do COMPRAS. */
export function lerComprasHistorico(folha: readonly (readonly unknown[])[]): LeituraHistorico | null {
  const r = folha.slice(0, 25).findIndex((l) => { const c = l.map(compacto); return ["OBRA", "ESPECIALIDADE", "COMPRA", "FORNECEDOR"].every((x) => c.includes(x)); });
  if (r < 0) return null;
  const cab = folha[r].map(compacto);
  const [iObra, iEsp, iVenda, iSeco, iObj, iCompra, iData, iObs, iForn] =
    ["OBRA", "ESPECIALIDADE", "VENDA", "SECO", "OBJETIVO", "COMPRA", "DATA", "OBS", "FORNECEDOR"].map((x) => cab.indexOf(x));
  const iCom = folha.slice(0, r + 3).map((l) => l.map(compacto).indexOf("COMENTARIOS")).find((i) => i >= 0) ?? -1;
  const linhas: LinhaHistorico[] = [], obras = new Map<string, string>(), erros: string[] = [];
  let vazias = 0;
  for (let k = r + 1; k < folha.length; k++) {
    const row = folha[k];
    const cel = (i: number) => (i < 0 ? null : row[i]);
    const [tObra, tEsp] = [texto(cel(iObra)), texto(cel(iEsp))];
    if (!tObra) continue; // linha de totais ou em branco
    const o = tObra.match(/^([A-Za-z]{2})-?(\d{3,5}(?:\.\d{1,2})?)\s*-?\s*(.*)$/);
    if (!o) { erros.push(`Linha ${k + 1}: obra não reconhecida (${tObra.slice(0, 40)}).`); continue; }
    const obra = o[1].toUpperCase() + o[2];
    if (!obras.get(obra)) obras.set(obra, o[3].trim());
    const [venda, seco, objetivo, compra] = [iVenda, iSeco, iObj, iCompra].map((i) => euros(cel(i)));
    const forn = texto(cel(iForn)), obs = [texto(cel(iObs)), texto(cel(iCom))].filter(Boolean).join(" · ");
    if (!venda && !seco && !objetivo && !compra) { vazias++; continue; }
    const e = tEsp.match(/^([A-Za-z]{2,4})(?:\s*-\s*(.+))?$/);
    if (!e) { erros.push(`Linha ${k + 1}: especialidade não reconhecida (${tEsp.slice(0, 40) || "vazia"}).`); continue; }
    linhas.push({
      linha: k + 1, obra, obra_nome: obras.get(obra)!, familia: e[1].toUpperCase(), familia_nome: e[2] ?? e[1].toUpperCase(), tipo: e[1].toUpperCase() === "MO" ? "mao_obra" : "material",
      venda, seco, objetivo, compra: compra || null, data: dataCelula(cel(iData)),
      // Um número na coluna do fornecedor é um engano do Excel.
      fornecedor_texto: forn && !/^-?[\d.,\s]+$/.test(forn) ? forn.slice(0, 200) : null, observacoes: obs.slice(0, 1000) || null,
      anulado: /\bANULA(R|DO|DA)\b/.test(semAcentos(`${obs} ${forn}`)),
    });
  }
  return { linhas, obras, vazias, erros };
}

// Formas de escrever do Excel que não são o início do nome do fornecedor na app.
const ALIAS: [RegExp, string][] = [
  [/^BARCELT/, "BARCELTECNICA"], [/^PJ?LP?(J|P|$)/, "PJLPEREIRA"], [/^PJLP/, "PJLPEREIRA"], [/^BLOFLEX$/, "BOFLEX"], [/^BRUNO(LOPES)?$/, "BRUNORICARDOLOPES"],
  [/^DINOILUX$/, "DINOLUX"], [/^PROPSONIC$/, "PROSONIC"], [/^FELIZ$/, "OFELIZ"], [/^PROTECAO24H$/, "PROTECCAO24H"], [/^SIMBOLOS$/, "SIMOLOS"],
  [/^VISTAVERDE$/, "RASPBERRYMOOSE"], [/^(ARMASUL|RODEL|DOMCEL|URBAN)/, "$1"],
];

/** Fornecedor da app para o texto do Excel. Só devolve quando há um único possível; combinações ("A + B") ficam só em texto. */
export function encontrarFornecedor(txt: string | null, fornecedores: readonly { id: string; nome: string }[]): string | null {
  if (!txt || /[+/]|\s-\s/.test(txt)) return null;
  const c = compacto(txt);
  const a = ALIAS.find(([re]) => re.test(c));
  const chave = a ? (a[1] === "$1" ? c.match(a[0])![1] : a[1]) : c;
  if (chave.length < 3) return null;
  const n = fornecedores.filter((f) => compacto(f.nome).startsWith(chave));
  return n.length === 1 ? n[0].id : null;
}
