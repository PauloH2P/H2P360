// Vocabulário e regras das compras (encomendas, guias, fornecedores, artigos). Sem acesso à BD: serve páginas e testes.

export const ESTADOS_ENCOMENDA: Record<string, string> = {
  rascunho: "Rascunho",
  enviada: "Enviada",
  parcial: "Entrega parcial",
  entregue: "Entregue",
  faturada: "Faturada",
  anulada: "Anulada",
};
/** Estados que contam como custo comprometido (o rascunho ainda não é compromisso). */
export const ESTADOS_COMPROMETIDOS = ["enviada", "parcial", "entregue", "faturada"] as const;
/** Estados em aberto: ainda falta receber ou faturar. */
export const ESTADOS_ABERTOS = ["rascunho", "enviada", "parcial", "entregue"] as const;

export const UNIDADES = ["un", "m", "m2", "m3", "ml", "kg", "t", "l", "cx", "rolo", "cj", "vg", "h", "dia"] as const;

export const numeroEncomenda = (ano: number, numero: number) => `ENC ${ano}/${String(numero).padStart(4, "0")}`;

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

/**
 * Estado que a encomenda deve ter depois de uma guia ou fatura.
 * Rascunho e anulada não mudam sozinhos. Faturada quando as faturas cobrem o total;
 * entregue quando as guias cobrem todas as linhas; parcial quando já chegou alguma coisa.
 */
export function estadoCalculado(
  atual: string,
  linhas: readonly { quantidade: number; recebida: number }[],
  total: number,
  faturado: number,
): string {
  if (atual === "rascunho" || atual === "anulada") return atual;
  if (total > 0 && faturado + 0.005 >= total) return "faturada";
  if (linhas.length && linhas.every((l) => l.recebida + 1e-9 >= l.quantidade)) return "entregue";
  if (linhas.some((l) => l.recebida > 0)) return "parcial";
  return "enviada";
}

/** Alertas de uma encomenda na lista. */
export function alertasEncomenda(e: { estado: string; total: number; n_linhas: number; data_entrega_prevista: string | null }, hoje = new Date()) {
  const out: { texto: string; nivel: "aviso" | "urgente" }[] = [];
  if (e.estado === "anulada") return out;
  if (e.total <= 0) out.push({ texto: e.n_linhas ? "Encomenda a 0 €" : "Sem linhas", nivel: "urgente" });
  if (e.data_entrega_prevista && (e.estado === "enviada" || e.estado === "parcial")) {
    const d = Math.floor((new Date(e.data_entrega_prevista + "T00:00:00").getTime() - hoje.getTime()) / 86400000) + 1;
    if (d < 0) out.push({ texto: `Entrega em atraso (${-d} dias)`, nivel: "urgente" });
  }
  return out;
}

/** Margem prevista da obra: valor adjudicado menos o custo previsto (comprometido em materiais + mão de obra). */
export function margemObra(o: { valor_adjudicado: number | null; comprometido: number; mao_obra: number }) {
  const custo = o.comprometido + o.mao_obra;
  if (!o.valor_adjudicado) return { custo, margem: null, margem_pct: null };
  const margem = o.valor_adjudicado - custo;
  return { custo, margem, margem_pct: (margem / o.valor_adjudicado) * 100 };
}
