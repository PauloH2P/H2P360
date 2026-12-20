import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarFamilias, obterArtigo } from "@/lib/dados/compras";
import { euro } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { codigosUnidades } from "@/lib/dados/tabelas";
import { FormArtigo } from "@/components/FormsCompras";

export default async function ArtigoPage({ params }: PageProps<"/artigos/[id]">) {
  const { id } = await params;
  const s = await exigir("encomendas", "ver");
  const a = await obterArtigo(id);
  if (!a) notFound();
  const [familias, unidades] = await Promise.all([listarFamilias(), codigosUnidades()]);
  return (
    <div className="space-y-4">
      <Link href="/artigos" className="text-sm text-brand-ink hover:underline">← Artigos</Link>
      <div>
        <h1 className="text-2xl font-bold"><span className="font-mono">{a.referencia}</span> {a.designacao}</h1>
        <p className="text-muted">Último preço de custo {euro(a.preco_custo, 2)} · atualizado {dataPt(a.preco_atualizado_em)}</p>
      </div>
      {podeTodos(s, "encomendas", "editar") && (
        <div className="cartao"><FormArtigo a={a} familias={familias.filter((f) => f.ativa || f.codigo === a.familia_codigo)} unidades={unidades} /></div>
      )}
      <p className="text-sm text-muted">O preço de custo atualiza-se sozinho quando se regista uma guia de entrada com este artigo.</p>
    </div>
  );
}
