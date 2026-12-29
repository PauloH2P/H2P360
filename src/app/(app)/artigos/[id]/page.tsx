import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listaFornecedores, listarFamilias, obterArtigo } from "@/lib/dados/compras";
import { listarPrecosArtigo } from "@/lib/dados/precos";
import { euro } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { codigosUnidades } from "@/lib/dados/tabelas";
import { FormArtigo } from "@/components/FormsCompras";
import { TabelaPrecos } from "@/components/Precos";

export default async function ArtigoPage({ params }: PageProps<"/artigos/[id]">) {
  const { id } = await params;
  const s = await exigir("artigos", "ver");
  const a = await obterArtigo(id);
  if (!a) notFound();
  const verPrecos = podeTodos(s, "fornecedores", "ver"), editarPrecos = podeTodos(s, "fornecedores", "editar");
  const [familias, unidades, precos, fornecedores] = await Promise.all([
    listarFamilias(), codigosUnidades(), verPrecos ? listarPrecosArtigo(id) : [], editarPrecos ? listaFornecedores() : [],
  ]);
  return (
    <div className="space-y-4">
      <Link href="/artigos" className="text-sm text-brand-ink hover:underline">← Artigos</Link>
      <div>
        <h1 className="text-2xl font-bold"><span className="font-mono">{a.referencia}</span> {a.designacao}</h1>
        <p className="text-muted">Último preço de custo {euro(a.preco_custo, 2)} · atualizado {dataPt(a.preco_atualizado_em)}</p>
      </div>
      {podeTodos(s, "artigos", "editar") && (
        <div className="cartao"><FormArtigo a={a} familias={familias.filter((f) => f.ativa || f.codigo === a.familia_codigo)} unidades={unidades} /></div>
      )}
      {verPrecos && (
        <section className="cartao space-y-3">
          <h2 className="font-semibold">Preços por fornecedor</h2>
          <TabelaPrecos fixo={{ artigo_id: a.id }} editar={editarPrecos} opcoes={fornecedores.map((f) => ({ id: f.id, rotulo: f.nome }))} vazio="Ainda sem preços de fornecedores."
            linhas={precos.map((p) => ({ id: p.fornecedor_id, nome: p.fornecedor, href: `/fornecedores/${p.fornecedor_id}/artigos`, familia: null, unidade: a.unidade, inativo: !p.ativo,
              referencia_fornecedor: p.referencia_fornecedor, preco: p.preco, desconto_pct: p.desconto_pct, data: p.preco_atualizado_em }))} />
        </section>
      )}
      <p className="text-sm text-muted">O preço de custo atualiza-se sozinho quando se regista uma guia de entrada com este artigo.</p>
    </div>
  );
}
