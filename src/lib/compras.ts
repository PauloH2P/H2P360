// Formatos e regras das compras (fornecedores, artigos, custos). Sem acesso à BD: serve páginas e testes.

export const UNIDADES = ["un", "m", "m2", "m3", "ml", "kg", "t", "l", "cx", "rolo", "cj", "vg", "h", "dia"] as const;

/** Formato único pt-PT: 1 599,56 € */
export function euro(v: number | string | null | undefined, casas = 2) {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("pt-PT", { style: "currency", currency: "EUR", minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: "always" });
}

export const pct = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v.toLocaleString("pt-PT", { maximumFractionDigits: 1 })} %`;

export const qtd = (v: number | string) => Number(v).toLocaleString("pt-PT", { maximumFractionDigits: 3 });

/** Margem prevista da obra: valor adjudicado menos o custo previsto (comprometido em materiais + mão de obra). */
export function margemObra(o: { valor_adjudicado: number | null; comprometido: number; mao_obra: number }) {
  const custo = o.comprometido + o.mao_obra;
  if (!o.valor_adjudicado) return { custo, margem: null, margem_pct: null };
  const margem = o.valor_adjudicado - custo;
  return { custo, margem, margem_pct: (margem / o.valor_adjudicado) * 100 };
}
