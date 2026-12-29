import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarFamilias, obterFornecedor } from "@/lib/dados/compras";
import { listarDocs } from "@/lib/dados/docs";
import { listarPrecosFornecedor } from "@/lib/dados/precos";
import { ListaDocs } from "@/components/ListaDocs";
import { nomesTiposFornecedor } from "@/lib/compras";
import { FormFornecedor } from "@/components/FormsCompras";

export default async function FornecedorPage({ params }: PageProps<"/fornecedores/[id]">) {
  const { id } = await params;
  const s = await exigir("fornecedores", "ver");
  const f = await obterFornecedor(id);
  if (!f) notFound();
  const editar = podeTodos(s, "fornecedores", "editar");
  const [familias, encomendas, precos] = await Promise.all([listarFamilias(), listarDocs(s, { fornecedorId: id, limite: 50 }), listarPrecosFornecedor(id)]);
  const nomes = new Map(familias.map((x) => [x.codigo, x.nome]));

  return (
    <div className="space-y-4">
      <Link href="/fornecedores" className="text-sm text-brand-ink hover:underline">← Fornecedores</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{f.nome}</h1>
          <p className="text-muted">{[f.nif && `NIF ${f.nif}`, f.localidade, !f.ativo && "Inativo"].filter(Boolean).join(" · ")}</p>
        </div>
        <Link href={`/fornecedores/${id}/artigos`} className="btn-sec">Artigos e preços ({precos.length})</Link>
      </div>
      <div className="cartao">
        {editar ? <FormFornecedor f={f} familias={familias.filter((x) => x.ativa || f.familias.includes(x.codigo))} /> : (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {([["Email", f.email], ["Telemóvel", f.telemovel], ["Telefone", f.telefone], ["Contacto", f.contacto],
               ["Morada", [f.morada, f.codigo_postal, f.localidade].filter(Boolean).join(", ")], ["Condições de pagamento", f.condicoes_pagamento],
               ["Tipo", nomesTiposFornecedor(f.tipos)], ["Famílias", f.familias.map((c) => `${c} ${nomes.get(c) ?? ""}`).join(", ")], ["Notas", f.notas]] as [string, string | null][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v || "—"}</dd></div>
            ))}
          </dl>
        )}
      </div>
      <section className="cartao space-y-2">
        <h2 className="font-semibold">Documentos ({f.n_encomendas})</h2>
        <ListaDocs docs={encomendas} vazio="Ainda sem documentos." mostrar="obra" />
      </section>
    </div>
  );
}
