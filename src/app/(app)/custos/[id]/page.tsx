import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { pode, podeAlgumDoc } from "@/lib/permissoes";
import { custosObraPorFornecedor, custosPorObra, listarDocs } from "@/lib/dados/docs";
import { faturadoPorObra } from "@/lib/dados/financeiro";
import { eUuid } from "@/lib/dados/colaboradores";
import { euro, margemObra, pct } from "@/lib/compras";
import { ListaDocs } from "@/components/ListaDocs";

export default async function CustosObraPage({ params }: PageProps<"/custos/[id]">) {
  const { id } = await params;
  const s = await exigir("custos", "ver");
  if (!eUuid(id)) notFound();
  const [o] = await custosPorObra(id);
  if (!o) notFound();
  const m = margemObra(o);
  const [porFornecedor, encomendas, porObra] = await Promise.all([custosObraPorFornecedor(id), listarDocs(s, { obraId: id, limite: 200 }), faturadoPorObra()]);
  const faturado = porObra.find((x) => x.id === id);
  const cartoes: [string, number | null, string?][] = [
    ["Valor adjudicado", o.valor_adjudicado], ["Comprometido (encomendas fechadas)", o.comprometido], ["Faturado pelos fornecedores", o.faturado_fornecedores],
    ["Mão de obra", o.mao_obra], ["Custo previsto", m.custo], ["Margem prevista", m.margem, m.margem_pct !== null ? pct(m.margem_pct) : undefined],
  ];

  return (
    <div className="space-y-4">
      <Link href="/custos" className="text-sm text-brand-ink hover:underline">← Custos e margem</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold"><span className="font-mono">{o.codigo}</span> {o.nome}</h1>
          <p className="text-muted">Objetivo de margem {pct(o.margem_prevista_pct)} · {o.abertas} encomenda(s) em aberto</p>
        </div>
        <div className="flex gap-2">
          {pode(s, "obras", "ver") && <Link href={`/obras/${o.id}`} className="btn-sec">Ficha da obra</Link>}
          {podeAlgumDoc(s, "criar") && <Link href={`/documentos-emitidos/novo?obra=${o.id}`} className="btn">+ Documento</Link>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {cartoes.map(([k, v, extra]) => (
          <div key={k} className="cartao">
            <div className="text-xs text-muted">{k}</div>
            <div className={`text-xl font-bold tabular-nums ${k === "Margem prevista" && v !== null && v < 0 ? "text-negative" : ""}`}>{euro(v)} {extra && <span className="text-sm">({extra})</span>}</div>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted">Autos aprovados pelo cliente: {euro(faturado?.aprovado ?? 0)} (enviados {euro(faturado?.enviado ?? 0)}).</p>

      <section className="cartao space-y-2">
        <h2 className="font-semibold">Comprometido por fornecedor</h2>
        {porFornecedor.map((f) => (
          <div key={f.fornecedor} className="flex justify-between border-b border-line pb-1 text-sm last:border-0">
            <span>{f.fornecedor} <span className="text-xs text-muted">({f.n})</span></span>
            <span className="tabular-nums">{euro(f.comprometido)} <span className="text-xs text-muted">· recebido {euro(f.recebido)}</span></span>
          </div>
        ))}
        {!porFornecedor.length && <p className="text-sm text-muted">Sem encomendas fechadas.</p>}
      </section>

      <section className="cartao space-y-2">
        <h2 className="font-semibold">Documentos da obra</h2>
        <ListaDocs docs={encomendas} vazio="Ainda sem documentos." />
      </section>
    </div>
  );
}
