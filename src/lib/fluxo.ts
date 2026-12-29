// Vocabulário e regras do fluxo orçamento → obra → mapa comparativo → compras → autos, e das bobines.
// Sem acesso à BD: serve páginas, ações e testes.

export const ESTADOS_ORCAMENTO = {
  elaboracao: "Em elaboração", enviado: "Enviado", negociacao: "Em negociação", adjudicado: "Adjudicado", perdido: "Perdido",
} as const;
export type EstadoOrcamento = keyof typeof ESTADOS_ORCAMENTO;

export const TIPOS_MAPA = { material: "Material", mao_obra: "Mão de obra" } as const;
export type TipoMapa = keyof typeof TIPOS_MAPA;

export const TIPOS_DOC_BOBINE = { guia_transporte: "Guia de transporte", guia_remessa: "Guia de remessa", fatura: "Fatura" } as const;
export const MOVIMENTOS_BOBINE: Record<string, string> = { entrada: "Entrada", transferencia: "Transferência", devolucao: "Devolução ao fornecedor" };

export const nomeVersao = (v: number) => `R${v}`;

/** Diferença da compra face a uma referência (seco ou objetivo). Positiva = poupança. */
export const diferenca = (referencia: number, compra: number | null) =>
  compra === null ? null : Math.round((referencia - compra) * 100) / 100;

/** Próximo código a partir dos que existem: prefixo + maior número + 1 (IE117 → IE118). */
export function proximoCodigo(codigos: string[], prefixo: string): string {
  const nums = codigos.map((c) => c.match(new RegExp(`^${prefixo}(\\d+)`))?.[1]).filter((n): n is string => !!n);
  const maior = nums.reduce((m, n) => Math.max(m, Number(n)), 0);
  const casas = Math.max(3, ...nums.map((n) => n.length));
  return prefixo + String(maior + 1).padStart(casas, "0");
}

// ---------- Importar o Excel do orçamento (formato MC_ / MC_MO) ----------

export const MAX_LINHAS_MAPA = 3000;
export type LinhaMapaXls = {
  artigo: string | null; descricao: string; unidade: string | null; quantidade: number; familia: string; venda_unit: number; seco_unit: number;
};

const sem = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Número de uma célula: número do Excel ou texto pt-PT ("1 234,50 €"). */
export function numeroCelula(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let t = String(v ?? "").replace(/[\s\u00a0€]/g, "");
  if (!t || t === "-") return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Lê uma folha com as colunas do MC_: ARTIGO, DESCRIÇÃO, UN, QT, FAM., VENDA (P. UN.) e SECO (P. UN.).
 * Aceita também o "Mapa Comparativo" dos orçamentos: "Preço ao Cliente" e "Preço seco", com MATERIAL e MÃO-DE-OBRA na linha de baixo.
 * Aí o preço ao cliente inclui tudo e fica no mapa de material (como no COMPRAS); o de mão de obra só leva o seco.
 * Os capítulos (linhas sem quantidade) ficam de fora. Devolve null se a folha não tiver estes cabeçalhos.
 */
export function lerLinhasMapa(folha: readonly (readonly unknown[])[], tipo: TipoMapa = "material"): { linhas: LinhaMapaXls[]; erros: string[] } | null {
  for (let r = 0; r < Math.min(folha.length, 25); r++) {
    const cab = folha[r].map(sem);
    const col = (f: (t: string) => boolean) => cab.findIndex(f);
    const i = {
      artigo: col((t) => t === "artigo" || t === "art"), descricao: col((t) => t.startsWith("descricao") || t.startsWith("designacao")),
      unidade: col((t) => ["un", "und", "unid", "unidade"].includes(t)), quantidade: col((t) => ["qt", "qtd", "quant", "quantidade"].includes(t)),
      familia: col((t) => t === "fam" || t === "familia" || t === "especialidade"),
      venda: col((t) => t.startsWith("venda")), seco: col((t) => t.startsWith("seco") && !/^secoobje/.test(t)),
    };
    if (i.descricao < 0 || i.quantidade < 0 || i.familia < 0) continue;
    if (i.seco < 0) {
      const sub = (folha[r + 1] ?? []).map(sem);
      i.seco = sub.indexOf(tipo === "mao_obra" ? "maodeobra" : "material");
      if (tipo === "material" && i.venda < 0) i.venda = col((t) => t === "precoaocliente");
    }
    if (i.seco < 0) return { linhas: [], erros: ["Não encontrei a coluna do preço seco (SECO, ou MATERIAL / MÃO-DE-OBRA por baixo de Preço seco)."] };
    const linhas: LinhaMapaXls[] = [];
    const erros: string[] = [];
    for (let k = r + 1; k < folha.length; k++) {
      const row = folha[k];
      const txt = (c: number) => (c < 0 ? "" : String(row[c] ?? "").trim());
      const quantidade = numeroCelula(row[i.quantidade]);
      const descricao = txt(i.descricao);
      if (!quantidade || quantidade <= 0 || !descricao || descricao === "0") continue;
      const familia = txt(i.familia).toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9_.-]{0,19}$/.test(familia) || familia === "0") { erros.push(`Linha ${k + 1}: falta a família (FAM.).`); continue; }
      const venda = i.venda < 0 ? 0 : numeroCelula(row[i.venda]) ?? 0;
      const seco = numeroCelula(row[i.seco]) ?? 0;
      if (venda < 0 || seco < 0) { erros.push(`Linha ${k + 1}: preço negativo.`); continue; }
      const artigo = txt(i.artigo);
      linhas.push({
        artigo: artigo && artigo !== "0" ? artigo.slice(0, 50) : null, descricao: descricao.slice(0, 2000), unidade: txt(i.unidade).slice(0, 10) || null,
        quantidade: Math.round(quantidade * 1000) / 1000, familia, venda_unit: Math.round(venda * 10000) / 10000, seco_unit: Math.round(seco * 10000) / 10000,
      });
    }
    return { linhas: linhas.filter((l) => l.quantidade > 0), erros };
  }
  return null;
}

/** Texto lido de um QR code → o que procurar: um id da app (URL da etiqueta) ou um código escrito (n.º inventário, série, matrícula). */
export function lerCodigoQr(texto: string): { tipo: "ferramentas" | "viaturas"; id: string } | { codigo: string } | null {
  const t = texto.trim().slice(0, 500);
  if (!t) return null;
  const m = t.match(/\/(ferramentas|viaturas)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i);
  if (m) return { tipo: m[1].toLowerCase() as "ferramentas" | "viaturas", id: m[2].toLowerCase() };
  return { codigo: t.slice(0, 100) };
}
