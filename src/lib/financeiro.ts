// Regras do FINANCEIRO sem acesso à BD nem à rede: faturas do TOConline, ficheiro dos centros de custo e Excel dos autos de medição.
import { numeroCelula } from "./fluxo";

const sem = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const texto = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
export const arred2 = (n: number) => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100;
type Folha = readonly (readonly unknown[])[];

function dataCelula(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const t = texto(v);
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/), pt = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return iso ? iso[0] : pt ? `${pt[3]}-${pt[2].padStart(2, "0")}-${pt[1].padStart(2, "0")}` : null;
}

/** Código da obra escrito num texto: "Obra IE-104 Mar Shopping" → IE104. */
export function obraDoTexto(...textos: (string | null | undefined)[]): string | null {
  const m = textos.filter(Boolean).join(" ").match(/\bIE[\s-]?(\d{3})(\.\d{1,2})?(?!\d)/i);
  return m ? `IE${m[1]}${m[2] ?? ""}` : null;
}

/** "ft  2026/12" → "FT 2026/12", para casar o que foi escrito no auto com a fatura. */
export const numeroFatura = (t: string | null) => texto(t).toUpperCase().replace(/^([A-Z]{2})\s*(?=\S)/, "$1 ") || null;

// ---------- Faturas de venda do TOConline ----------

export const TIPOS_FATURA = ["FT", "FS", "FR", "NC", "ND"] as const;
export type FaturaLida = {
  toconline_id: string | null; numero: string; tipo: string; data: string; cliente_nome: string | null; cliente_nif: string | null;
  total_liquido: number; pendente: number | null; referencia: string | null; obra: string | null;
};
const eFatura = (t: string) => (TIPOS_FATURA as readonly string[]).includes(t);

/**
 * Uma página de commercial_sales_documents (JSON:API, ou os campos à vista). Null se a resposta não for uma lista.
 * `ids` traz todos os documentos da página, para saber se há mais páginas; `faturas` só os que são faturas ou notas.
 */
export function lerFaturasTOConline(corpo: unknown): { ids: string[]; faturas: FaturaLida[] } | null {
  const lista = Array.isArray(corpo) ? corpo : (corpo as { data?: unknown } | null)?.data;
  if (!Array.isArray(lista)) return null;
  const ids: string[] = [], faturas: FaturaLida[] = [];
  for (const x of lista) {
    const a = (x?.attributes ?? x ?? {}) as Record<string, unknown>;
    const id = String(x?.id ?? a.id ?? "");
    if (!id) continue;
    ids.push(id);
    const numero = numeroFatura(texto(a.document_no)), data = dataCelula(a.date), tipo = texto(a.document_type).toUpperCase() || numero?.slice(0, 2) || "";
    const valor = numeroCelula(a.net_total), pendente = numeroCelula(a.pending_total);
    if (!numero || !data || valor === null || !eFatura(tipo) || (a.status != null && String(a.status) !== "1")) continue;
    const ref = texto(a.external_reference), notas = texto(a.notes);
    faturas.push({
      toconline_id: id, numero, tipo, data, cliente_nome: texto(a.customer_business_name) || null, cliente_nif: texto(a.customer_tax_registration_number) || null,
      total_liquido: arred2(tipo === "NC" ? -Math.abs(valor) : valor), pendente: pendente === null ? null : arred2(pendente),
      referencia: (ref || notas).slice(0, 300) || null, obra: obraDoTexto(ref, notas),
    });
  }
  return { ids, faturas };
}

// ---------- Ficheiro dos centros de custo (folha Dados) ----------

/** Centros que o ficheiro soma na linha Estrutura. Na EST_Estrutura conta o débito; nos outros, o movimento. */
const CENTROS_ESTRUTURA = ["especializacaoferiassubferiaseencargos", "ferias", "baixamedica"];
export type Contabilidade = { estrutura: Map<string, number>; faturas: FaturaLida[]; semNumero: number };

/** Devolve null se a folha não tiver os cabeçalhos da exportação por centro de custo. */
export function lerContabilidade(folha: Folha): Contabilidade | null {
  const r = folha.slice(0, 30).findIndex((l) => { const c = l.map(sem); return ["codcentrodecusto", "codconta", "data", "movimento"].every((x) => c.includes(x)); });
  if (r < 0) return null;
  const cab = folha[r].map(sem);
  const [iCentro, iConta, iData, iComercial, iDoc, iDebito, iMov, iNome, iNif] =
    ["codcentrodecusto", "codconta", "data", "doccomercial", "doc", "debito", "movimento", "nomedoterceiro", "nifdoterceiro"].map((x) => cab.indexOf(x));
  const estrutura = new Map<string, number>(), faturas = new Map<string, FaturaLida>();
  let semNumero = 0;
  for (const row of folha.slice(r + 1)) {
    const cel = (i: number) => (i < 0 ? null : row[i]);
    const centro = texto(cel(iCentro)), data = dataCelula(cel(iData));
    if (!centro || !data) continue;
    const c = sem(centro), est = c === "estestrutura";
    if (est || CENTROS_ESTRUTURA.includes(c)) {
      const mes = `${data.slice(0, 7)}-01`;
      estrutura.set(mes, (estrutura.get(mes) ?? 0) + (numeroCelula(cel(est ? iDebito : iMov)) ?? 0));
      continue;
    }
    const tipo = texto(cel(iDoc)).toUpperCase();
    if (!eFatura(tipo) || !texto(cel(iConta)).startsWith("7")) continue;
    const numero = numeroFatura(texto(cel(iComercial))), valor = -(numeroCelula(cel(iMov)) ?? 0);
    if (!numero) { semNumero++; continue; }
    const f = faturas.get(numero);
    if (f) f.total_liquido += valor;
    else faturas.set(numero, {
      toconline_id: null, numero, tipo, data, cliente_nome: texto(cel(iNome)) || null, cliente_nif: texto(cel(iNif)) || null,
      total_liquido: valor, pendente: null, referencia: null, obra: obraDoTexto(centro),
    });
  }
  for (const [m, v] of estrutura) estrutura.set(m, arred2(v));
  return { estrutura, semNumero, faturas: [...faturas.values()].map((f) => ({ ...f, total_liquido: arred2(f.total_liquido) })) };
}

/** Percentagem da estrutura, como no ficheiro dos centros de custo: estrutura acumulada ÷ faturação acumulada. */
export const pctEstrutura = (estrutura: number, faturado: number) => (faturado > 0 && estrutura > 0 ? estrutura / faturado : null);

// ---------- Autos de medição ----------

export const TIPOS_AUTO = { contratual: "Contratual", trabalhos_mais: "Trabalhos a mais" } as const;
export type TipoAuto = keyof typeof TIPOS_AUTO;
export const eTipoAuto = (v: unknown): v is TipoAuto => typeof v === "string" && Object.hasOwn(TIPOS_AUTO, v);

export type LinhaContratoXls = { artigo: string | null; descricao: string; unidade: string | null; quantidade: number | null; preco_unit: number | null };
/** quantidades: posição da linha em `linhas` → quantidade medida nesse auto. */
export type AutoXls = { numero: number; mes: string | null; data: string | null; quantidades: Map<number, number> };
export type ContratoXls = { linhas: LinhaContratoXls[]; autos: AutoXls[]; subempreiteiro: boolean };

export const MAX_LINHAS_CONTRATO = 3000;
const dec = (n: number, casas: number) => Number(n.toFixed(casas));

/**
 * Lê uma folha dos autos da H2P (Pos., Designação, Uc, Qt. Contrato, Valor Unit. e uma coluna de quantidades por auto)
 * ou um orçamento com Descrição, Quantidade e preço de venda. Os capítulos ficam como títulos. Null se não tiver estes cabeçalhos.
 */
export function lerContrato(folha: Folha): ContratoXls | null {
  for (let r = 0; r < Math.min(folha.length, 25); r++) {
    const cab = folha[r].map(sem), sub = (folha[r + 1] ?? []).map(sem);
    const col = (f: (t: string) => boolean) => cab.findIndex(f);
    const iDesc = col((t) => t.startsWith("descricao") || t.startsWith("designacao"));
    const iQt = col((t) => ["qtcontrato", "qt", "qtd", "quant", "quantidade"].includes(t));
    if (iDesc < 0 || iQt < 0) continue;
    const iUn = col((t) => ["uc", "un", "und", "unid", "unidade"].includes(t)), iArt = col((t) => ["pos", "artigo", "art"].includes(t));
    let iPreco = sub.indexOf("valorunit");
    if (iPreco < 0) iPreco = col((t) => t.startsWith("venda") || ["precoaocliente", "precounitario", "precounit", "valorunit", "valorunitario", "punit", "preco"].includes(t));
    if (iPreco < 0) continue;

    const topo = folha.slice(0, r), rotulo = (n: string) => topo.find((l) => l.some((c) => sem(c) === n));
    const datas = rotulo("data"), meses = rotulo("mes");
    const colunas = cab.flatMap((t, i) => { const m = t.match(/^auton(\d{1,3})$/); return m ? [{ i, numero: Number(m[1]) }] : []; });
    const autos: AutoXls[] = colunas.map(({ i, numero }) => ({ numero, mes: dataCelula(meses?.[i])?.slice(0, 7) ?? null, data: dataCelula(datas?.[i]), quantidades: new Map() }));
    const linhas: LinhaContratoXls[] = [];
    for (const row of folha.slice(r + 1)) {
      const descricao = String(row[iDesc] ?? "").trim();
      if (!descricao || descricao === "0") continue;
      const q = numeroCelula(row[iQt]), p = numeroCelula(row[iPreco]);
      const medidas = colunas.map(({ i }) => numeroCelula(row[i]) ?? 0);
      const titulo = !q && !p && medidas.every((m) => !m);
      const artigo = texto(iArt < 0 ? "" : row[iArt]);
      medidas.forEach((m, k) => { const v = dec(m, 6); if (v) autos[k].quantidades.set(linhas.length, v); });
      linhas.push({
        artigo: artigo && artigo !== "0" ? artigo.slice(0, 50) : null, descricao: descricao.slice(0, 2000), unidade: texto(iUn < 0 ? "" : row[iUn]).slice(0, 10) || null,
        quantidade: titulo ? null : dec(q ?? 0, 6), preco_unit: titulo ? null : dec(p ?? 0, 10),
      });
    }
    return { linhas, autos: autos.filter((a) => a.quantidades.size), subempreiteiro: topo.some((l) => l.some((c) => sem(c).startsWith("subempreiteiro"))) };
  }
  return null;
}

export type FolhaExcel = { sheet: string; data: unknown[][] };
/** Primeira folha contratual e primeira de trabalhos a mais. As dos subempreiteiros (mão de obra) não são autos ao cliente. */
export function escolherFolhas(folhas: FolhaExcel[]): { contratos: Partial<Record<TipoAuto, ContratoXls>>; ignoradas: string[] } {
  const contratos: Partial<Record<TipoAuto, ContratoXls>> = {}, ignoradas: string[] = [];
  for (const f of folhas) {
    const c = lerContrato(f.data);
    if (!c?.linhas.some((l) => l.quantidade !== null)) continue;
    const tipo: TipoAuto = /mais|adicion/i.test(f.sheet) ? "trabalhos_mais" : "contratual";
    if (c.subempreiteiro || contratos[tipo]) ignoradas.push(f.sheet);
    else contratos[tipo] = c;
  }
  return { contratos, ignoradas };
}

/**
 * Data de envio de um auto importado. No Excel o ano vem muitas vezes trocado: se a data ficar a mais de 3 meses do mês do auto, vale o ano do mês.
 */
export function dataEnvio(mes: string, data: string | null): string | null {
  if (!data) return null;
  const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
  if (dias(data, `${mes}-15`) <= 92) return data;
  const outra = `${mes.slice(0, 4)}${data.slice(4)}`;
  return !Number.isNaN(Date.parse(outra)) && dias(outra, `${mes}-15`) <= 92 ? outra : null;
}

export type LinhaAuto = {
  id: string; artigo: string | null; descricao: string; unidade: string | null; quantidade: number | null; preco_unit: number | null; anterior: number; atual: number;
};
/** Totais do auto. Soma sem arredondar as linhas, como no Excel, e arredonda só no fim. */
export function totaisAuto(linhas: Pick<LinhaAuto, "quantidade" | "preco_unit" | "anterior" | "atual">[]) {
  const s = (f: (l: (typeof linhas)[number]) => number) => arred2(linhas.reduce((t, l) => t + f(l) * (l.preco_unit ?? 0), 0));
  const contrato = s((l) => l.quantidade ?? 0), anterior = s((l) => l.anterior), atual = s((l) => l.atual), acumulado = s((l) => l.anterior + l.atual);
  return { contrato, anterior, atual, acumulado, saldo: arred2(contrato - acumulado) };
}

/** As linhas escolhidas e os títulos que ficam logo por cima delas. */
export function comTitulos<T extends { quantidade: number | null }>(linhas: T[], manter: (l: T) => boolean): T[] {
  const r: T[] = [];
  let titulos: T[] = [], anteriorTitulo = false;
  for (const l of linhas) {
    if (l.quantidade === null) {
      titulos = anteriorTitulo ? [...titulos, l] : [l];
      anteriorTitulo = true;
      if (manter(l)) { r.push(...titulos); titulos = []; }
      continue;
    }
    anteriorTitulo = false;
    if (manter(l)) { r.push(...titulos, l); titulos = []; }
  }
  return r;
}

/** Quantidade escrita à mão: "1.234,5", "1234.5" ou vazio (0). Null se não for um número. */
export function lerQuantidade(t: string): number | null {
  const s = t.replace(/\s/g, "");
  if (!s) return 0;
  const n = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  return /^-?(\d+\.?\d*|\.\d+)$/.test(n) ? dec(Number(n), 6) : null;
}
