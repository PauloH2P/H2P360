import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { custosObraPorFornecedor, custosPorObra, listarEncomendas } from "@/lib/dados/compras";
import { eUuid } from "@/lib/dados/colaboradores";
import { alertasEncomenda, euro, margemObra, numeroEncomenda, pct } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { EstadoEncomenda, Pilulas } from "@/components/Compras";

export default async function CustosObraPage({ params }: PageProps<"/custos/[id]">) {
  const { id } = await params;
  const s = await exigir("custos", "ver");
  if (!eUuid(id)) notFound();
  const [o] = await custosPorObra(id);
  if (!o) notFound();
  const m = margemObra(o);
  const [porFornecedor, encomendas] = await Promise.all([custosObraPorFornecedor(id), listarEncomendas({ obraId: id })]);
  const cartoes: [string, number | null, string?][] = [
    ["Valor adjudicado", o.valor_adjudicado], ["Comprometido (encomendas)", o.comprometido], ["Materiais recebidos", o.recebido],
    ["Mão de obra", o.mao_obra], ["Custo previsto", m.custo], ["Margem prevista", m.margem, m.margem_pct !== null ? pct(m.margem_pct) : undefined],
  ];

  return (
    <div className="space-y-4">
      <Link href="/custos" className="text-sm text-brand-ink hover:underline">← Custos e margem</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold"><span className="font-mono">{o.codigo}</span> {o.nome}</h1>
          <p className="text-muted">Objetivo de margem {pct(o.margem_prevista_pct)} · {o.abertas} encomendas em aberto</p>
        </div>
        <div className="flex gap-2">
          {pode(s, "obras", "ver") && <Link href={`/obras/${o.id}`} className="btn-sec">Ficha da obra</Link>}
          {pode(s, "encomendas", "criar") && <Link href={`/encomendas/nova?obra=${o.id}`} className="btn">+ Encomenda</Link>}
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
      <p className="text-sm text-muted">Faturado ao cliente: chega com os autos de medição.</p>

      <section className="cartao space-y-2">
        <h2 className="font-semibold">Comprometido por fornecedor</h2>
        {porFornecedor.map((f) => (
          <div key={f.fornecedor} className="flex justify-between border-b border-line pb-1 text-sm last:border-0">
            <span>{f.fornecedor} <span className="text-xs text-muted">({f.n})</span></span>
            <span className="tabular-nums">{euro(f.comprometido)} <span className="text-xs text-muted">· recebido {euro(f.recebido)}</span></span>
          </div>
        ))}
        {!porFornecedor.length && <p className="text-sm text-muted">Sem encomendas enviadas.</p>}
      </section>

      {pode(s, "encomendas", "ver") && (
        <section className="cartao space-y-2">
          <h2 className="font-semibold">Encomendas da obra</h2>
          {encomendas.map((e) => (
            <Link key={e.id} href={`/encomendas/${e.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 text-sm last:border-0 hover:bg-brand-tint/40">
              <span><span className="font-mono font-semibold">{numeroEncomenda(e.ano, e.numero)}</span> · {dataPt(e.data)} · {e.fornecedor.nome}</span>
              <span className="flex items-center gap-2"><Pilulas alertas={alertasEncomenda(e)} /><EstadoEncomenda estado={e.estado} /><span className="tabular-nums">{euro(e.total)}</span></span>
            </Link>
          ))}
          {!encomendas.length && <p className="text-sm text-muted">Ainda sem encomendas.</p>}
        </section>
      )}
    </div>
  );
}
