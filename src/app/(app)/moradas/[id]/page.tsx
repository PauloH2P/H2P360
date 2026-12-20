import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listaObras } from "@/lib/dados/compras";
import { obterMorada } from "@/lib/dados/tabelas";
import { FormMorada } from "@/components/FormsCompras";

export default async function MoradaPage({ params }: PageProps<"/moradas/[id]">) {
  const { id } = await params;
  const s = await exigir("encomendas", "ver");
  const m = await obterMorada(id);
  if (!m) notFound();
  const editar = podeTodos(s, "encomendas", "editar");
  const obras = editar ? await listaObras() : [];
  return (
    <div className="space-y-4">
      <Link href="/moradas" className="text-sm text-brand-ink hover:underline">← Moradas</Link>
      <div>
        <h1 className="text-2xl font-bold">{m.descricao}</h1>
        <p className="text-muted">{[m.morada, [m.codigo_postal, m.localidade].filter(Boolean).join(" "), m.pais].filter(Boolean).join(" · ")}</p>
      </div>
      {editar ? (
        <div className="cartao"><FormMorada m={m} obras={m.obra_id && !obras.some((o) => o.id === m.obra_id) ? [...obras, { id: m.obra_id, codigo: m.obra_codigo ?? "", nome: "" }] : obras} /></div>
      ) : (
        <div className="cartao space-y-1 text-sm">
          {m.contacto && <p>Contacto: {m.contacto}{m.telemovel && ` · ${m.telemovel}`}{m.email && ` · ${m.email}`}</p>}
          {m.distrito && <p>Distrito: {m.distrito}</p>}
          {m.obra_codigo && <p>Obra: {m.obra_codigo}</p>}
          {m.observacoes && <p className="whitespace-pre-line">{m.observacoes}</p>}
        </div>
      )}
    </div>
  );
}
