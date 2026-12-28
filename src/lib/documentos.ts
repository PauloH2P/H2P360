// Vocabulário e regras do motor de documentos (requisições, cotações, encomendas, guias, faturas).
// Sem acesso à BD: serve páginas, ações e testes.
import type { Modulo } from "@/lib/permissoes";

export const NATUREZAS = {
  requisicao: "Requisição",
  cotacao: "Pedido de cotação",
  encomenda: "Encomenda",
  guia: "Guia de receção",
  fatura: "Fatura de compra",
  transporte: "Guia de transporte",
  outro: "Outro",
} as const;
export type Natureza = keyof typeof NATUREZAS;
export const eNatureza = (v: unknown): v is Natureza => typeof v === "string" && v in NATUREZAS;

export const TIPOS_ENTIDADE = { interno: "Interno", clientes: "Clientes", fornecedores: "Fornecedores" } as const;
export type TipoEntidade = keyof typeof TIPOS_ENTIDADE;

export const ESTADOS_DOC = { aberto: "Aberto", fechado: "Fechado", anulado: "Anulado" } as const;
export type EstadoDoc = keyof typeof ESTADOS_DOC;

/** Requisições usam as permissões de Requisições (o colaborador cria as suas); o resto usa Encomendas. */
export const moduloDe = (natureza: string): Modulo => (natureza === "requisicao" ? "requisicoes" : "encomendas");

/** De que documentos se podem importar linhas, por natureza do documento de destino (o circuito de compras). */
export const ORIGENS: Record<Natureza, Natureza[]> = {
  requisicao: [],
  cotacao: ["requisicao"],
  encomenda: ["requisicao", "cotacao"],
  guia: ["encomenda"],
  fatura: ["encomenda", "guia"],
  transporte: ["requisicao"], // material do armazém que satisfaz o pedido da obra
  outro: ["requisicao", "cotacao", "encomenda", "guia", "fatura", "outro"],
};
export const origensDe = (natureza: string): Natureza[] => (eNatureza(natureza) ? ORIGENS[natureza] : []);

/** O passo seguinte do circuito de compras, para o botão que transforma um documento noutro. */
export const SEGUINTE: Partial<Record<string, Natureza>> = { requisicao: "encomenda", encomenda: "fatura" };

/** ENC IT120/0005, ou GT 2026/0001 nos tipos que não levam a obra no número. */
export const numeroDoc = (codigo: string | null, serie: string, numero: number) =>
  `${codigo || "DOC"} ${serie}/${String(numero).padStart(4, "0")}`;

export const totalLinha = (q: number, preco: number, desconto: number) => Math.round(q * preco * (1 - desconto / 100) * 100) / 100;

export const pendente = (quantidade: number, satisfeita: number) => Math.max(Math.round((quantidade - satisfeita) * 1000) / 1000, 0);

/** Série por omissão: a ativa que cobre a data; senão a primeira ativa. */
export function seriePara<T extends { id: string; data_inicio: string | null; data_fim: string | null; ativo: boolean }>(series: T[], data: string): T | undefined {
  const ativas = series.filter((s) => s.ativo);
  return ativas.find((s) => (!s.data_inicio || s.data_inicio.slice(0, 10) <= data) && (!s.data_fim || s.data_fim.slice(0, 10) >= data)) ?? ativas[0];
}

// ---------- Importar linhas de outro documento ----------

export type LinhaOrigem = {
  id: string; artigo_id: string | null; referencia: string | null; designacao: string; unidade: string;
  preco_unitario: number; desconto_pct: number; iva_pct: number; a_levar: number;
};
export type LinhaImportada = Omit<LinhaOrigem, "id" | "a_levar"> & { quantidade: number; origens: { id: string; quantidade: number }[] };

/** Junta as linhas escolhidas; com agrupar, linhas iguais (artigo/ref., designação, unidade, preço, desconto, IVA) ficam numa só, com todas as origens. */
export function linhasAImportar(linhas: LinhaOrigem[], agrupar: boolean): LinhaImportada[] {
  const out: LinhaImportada[] = [];
  const chaves = new Map<string, LinhaImportada>();
  for (const l of linhas) {
    if (!(l.a_levar > 0)) continue;
    const { id, a_levar, ...resto } = l;
    const chave = JSON.stringify([l.artigo_id ?? l.referencia ?? "", l.designacao.trim().toLowerCase(), l.unidade, l.preco_unitario, l.desconto_pct, l.iva_pct]);
    const existente = agrupar ? chaves.get(chave) : undefined;
    if (existente) {
      existente.quantidade = Math.round((existente.quantidade + a_levar) * 1000) / 1000;
      existente.origens.push({ id, quantidade: a_levar });
    } else {
      const nova = { ...resto, quantidade: a_levar, origens: [{ id, quantidade: a_levar }] };
      out.push(nova);
      if (agrupar) chaves.set(chave, nova);
    }
  }
  return out;
}

// ---------- Importar linhas de um Excel ----------

export const MAX_LINHAS_XLS = 500;
export const MAX_BYTES_XLS = 5 * 1024 * 1024;

const sem = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9%]/g, "");
const COLUNAS: Record<"referencia" | "designacao" | "quantidade" | "unidade" | "preco_unitario" | "desconto_pct", string[]> = {
  referencia: ["ref", "referencia", "artigo", "codigo", "codartigo", "codigoartigo"],
  designacao: ["designacao", "descricao", "nome", "nomeartigo", "design"],
  quantidade: ["qt", "qtd", "quantidade", "qtde", "quant"],
  unidade: ["un", "unid", "unidade"],
  preco_unitario: ["preco", "precounitario", "precounit", "pu", "valorunitario", "preco1"],
  desconto_pct: ["desc", "desconto", "desconto%", "desc%"],
};

const numeroCel = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = String(v).trim().replace(/\s|€|%/g, "");
  if (!t) return null;
  const n = Number(/,\d{1,4}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

export type LinhaXls = { referencia: string | null; designacao: string; quantidade: number; unidade: string | null; preco_unitario: number; desconto_pct: number };

/**
 * Lê as linhas de uma folha (lista de linhas, primeira com cabeçalhos nas primeiras 10 linhas).
 * Precisa de Designação (ou Referência) e Quantidade. Ignora linhas vazias e de quantidade 0.
 */
export function lerLinhasXls(folha: readonly (readonly unknown[])[]): { linhas: LinhaXls[]; erros: string[] } {
  const erros: string[] = [];
  let cab = -1;
  let idx: Partial<Record<keyof typeof COLUNAS, number>> = {};
  for (let r = 0; r < Math.min(folha.length, 10) && cab < 0; r++) {
    const m: typeof idx = {};
    folha[r].forEach((c, i) => {
      const t = sem(String(c ?? ""));
      for (const [k, nomes] of Object.entries(COLUNAS) as [keyof typeof COLUNAS, string[]][]) if (m[k] === undefined && nomes.includes(t)) m[k] = i;
    });
    if (m.quantidade !== undefined && (m.designacao !== undefined || m.referencia !== undefined)) { cab = r; idx = m; }
  }
  if (cab < 0) return { linhas: [], erros: ["Não encontrei os cabeçalhos: é preciso uma coluna Designação (ou Referência) e uma Quantidade."] };
  const linhas: LinhaXls[] = [];
  for (let r = cab + 1; r < folha.length; r++) {
    const row = folha[r];
    const txt = (k: keyof typeof COLUNAS) => (idx[k] === undefined ? "" : String(row[idx[k]!] ?? "").trim());
    const referencia = txt("referencia") || null;
    const designacao = txt("designacao") || referencia || "";
    const qBruto = idx.quantidade === undefined ? null : row[idx.quantidade];
    if (!designacao && (qBruto === null || qBruto === undefined || qBruto === "")) continue;
    const quantidade = numeroCel(qBruto);
    if (quantidade === null || quantidade < 0) { erros.push(`Linha ${r + 1}: quantidade inválida.`); continue; }
    if (quantidade === 0 || !designacao) continue;
    const preco = idx.preco_unitario === undefined ? 0 : numeroCel(row[idx.preco_unitario]) ?? 0;
    const desc = idx.desconto_pct === undefined ? 0 : numeroCel(row[idx.desconto_pct]) ?? 0;
    if (preco < 0 || desc < 0 || desc > 100) { erros.push(`Linha ${r + 1}: preço ou desconto inválido.`); continue; }
    linhas.push({ referencia, designacao: designacao.slice(0, 500), quantidade: Math.round(quantidade * 1000) / 1000, unidade: txt("unidade") || null,
      preco_unitario: Math.round(preco * 10000) / 10000, desconto_pct: desc });
  }
  if (linhas.length > MAX_LINHAS_XLS) erros.push(`O ficheiro tem ${linhas.length} linhas: o máximo é ${MAX_LINHAS_XLS} por documento.`);
  return { linhas, erros };
}

/** Lê um CSV (; ou ,) para o mesmo formato de folha. */
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^\uFEFF/, "");
  const primeira = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ";" : ",";
  const linhas: string[][] = [];
  let campo = "", linha: string[] = [], aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; linha.push(campo); linhas.push(linha); linha = []; campo = ""; }
    else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}


// ---------- Totais (rodapé do documento) ----------

export type LinhaTotais = { quantidade: number; preco_unitario: number; desconto_pct: number; iva_pct: number };
export type TotaisDoc = {
  bruto: number; descontos: number; base: number; iva: number; total: number;
  porTaxa: { taxa: number; base: number; iva: number }[];
};

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Totais do documento, linha a linha como na BD (total líquido arredondado a 2 casas; IVA da linha também).
 * Bruto = Σ Qtd × Preço; Descontos = Bruto − Base; Base = Σ total líquido; Total = Base + IVA.
 */
export function totaisDoc(linhas: readonly LinhaTotais[]): TotaisDoc {
  let bruto = 0, base = 0, iva = 0;
  const taxas = new Map<number, { base: number; iva: number }>();
  for (const l of linhas) {
    const q = Number(l.quantidade) || 0, p = Number(l.preco_unitario) || 0, t = Number(l.iva_pct) || 0;
    const b = totalLinha(q, p, Number(l.desconto_pct) || 0);
    const i = r2(b * t / 100);
    bruto += r2(q * p); base += b; iva += i;
    const x = taxas.get(t) ?? { base: 0, iva: 0 };
    x.base += b; x.iva += i;
    taxas.set(t, x);
  }
  bruto = r2(bruto); base = r2(base); iva = r2(iva);
  return {
    bruto, descontos: r2(bruto - base), base, iva, total: r2(base + iva),
    porTaxa: [...taxas].sort((a, b) => a[0] - b[0]).map(([taxa, v]) => ({ taxa, base: r2(v.base), iva: r2(v.iva) })),
  };
}

// ---------- Leitura de ficheiros (zona para largar ficheiros) ----------

/** Ficheiros que o Claude lê: PDF e fotografias; Excel e CSV leem-se no servidor e vão como texto. */
export const TIPOS_LEITURA = {
  "application/pdf": "pdf", "image/jpeg": "imagem", "image/png": "imagem", "image/webp": "imagem", "image/gif": "imagem",
} as const;
export const EXTENSOES_LEITURA = ".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xlsm,.csv";
export const MAX_BYTES_LEITURA = 10 * 1024 * 1024;

/** Normaliza nomes para comparar (sem acentos, sem pontuação, sem "Lda", "S.A.", "Unipessoal"). */
export function nomeComparavel(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(lda|limitada|s\.?\s?a|sa|unipessoal|sociedade|comercio|comercial|e filhos)\b\.?/g, " ")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

/** Procura a entidade pelo NIF; senão pelo nome (igual, ou um contido no outro com pelo menos 5 letras). */
export function encontrarEntidade<T extends { id: string; nome: string; nif?: string | null }>(lista: readonly T[], nome: string | null, nif: string | null): T | null {
  const n = nif?.replace(/\D/g, "").slice(-9);
  if (n && n.length === 9) {
    const porNif = lista.find((x) => x.nif === n);
    if (porNif) return porNif;
  }
  if (!nome) return null;
  const alvo = nomeComparavel(nome);
  if (alvo.length < 3) return null;
  const iguais = lista.filter((x) => nomeComparavel(x.nome) === alvo);
  if (iguais.length === 1) return iguais[0];
  if (alvo.length < 5) return null;
  const parecidos = lista.filter((x) => { const c = nomeComparavel(x.nome); return c.length >= 5 && (c.includes(alvo) || alvo.includes(c)); });
  return parecidos.length === 1 ? parecidos[0] : null;
}

/** "2026-12-28T08:30" (hora de Portugal, sem fuso) → "28/12/2026 às 08:30". */
export function dataHoraLocal(v: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(v ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]} às ${m[4]}` : null;
}

/** Morada numa só linha, ou null se não houver. */
export const linhaMorada = (m: { descricao: string; morada: string | null; codigo_postal: string | null; localidade: string | null } | null | undefined) =>
  m ? [m.descricao, m.morada, [m.codigo_postal, m.localidade].filter(Boolean).join(" ")].filter(Boolean).join(" · ") : null;
