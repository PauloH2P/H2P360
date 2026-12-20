import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarEncomendas, listarFamilias, obterFornecedor } from "@/lib/dados/compras";
import { euro, numeroEncomenda } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { EstadoEncomenda } from "@/components/Compras";
import { FormFornecedor } from "@/components/FormsCompras";

export default async function FornecedorPage({ params }: PageProps<"/fornecedores/[id]">) {
  const { id } = await params;
  const s = await exigir("encomendas", "ver");
  const f = await obterFornecedor(id);
  if (!f) notFound();
  const editar = podeTodos(s, "encomendas", "editar");
  const [familias, encomendas] = await Promise.all([listarFamilias(), listarEncomendas({ fornecedorId: id })]);
  const nomes = new Map(familias.map((x) => [x.codigo, x.nome]));

  return (
    <div className="space-y-4">
      <Link href="/fornecedores" className="text-sm text-brand-ink hover:underline">← Fornecedores</Link>
      <div>
        <h1 className="text-2xl font-bold">{f.nome}</h1>
        <p className="text-muted">{[f.nif && `NIF ${f.nif}`, f.localidade, !f.ativo && "Inativo"].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="cartao">
        {editar ? <FormFornecedor f={f} familias={familias.filter((x) => x.ativa || f.familias.includes(x.codigo))} /> : (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {([["Email", f.email], ["Telemóvel", f.telemovel], ["Telefone", f.telefone], ["Contacto", f.contacto],
               ["Morada", [f.morada, f.codigo_postal, f.localidade].filter(Boolean).join(", ")], ["Condições de pagamento", f.condicoes_pagamento],
               ["Famílias", f.familias.map((c) => `${c} ${nomes.get(c) ?? ""}`).join(", ")], ["Notas", f.notas]] as [string, string | null][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v || "—"}</dd></div>
            ))}
          </dl>
        )}
      </div>
      <section className="cartao space-y-2">
        <h2 className="font-semibold">Encomendas ({encomendas.length})</h2>
        {encomendas.slice(0, 50).map((e) => (
          <Link key={e.id} href={`/encomendas/${e.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 text-sm last:border-0 hover:bg-brand-tint/40">
            <span><span className="font-mono font-semibold">{numeroEncomenda(e.ano, e.numero)}</span> · {dataPt(e.data)} · {e.obra?.codigo ?? "sem obra"}</span>
            <span className="flex items-center gap-2"><EstadoEncomenda estado={e.estado} /><span className="tabular-nums">{euro(e.total)}</span></span>
          </Link>
        ))}
        {!encomendas.length && <p className="text-sm text-muted">Ainda sem encomendas.</p>}
      </section>
    </div>
  );
}
