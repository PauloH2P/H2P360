import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarArtigos, listarFamilias, obterFornecedor } from "@/lib/dados/compras";
import { listarPrecosFornecedor } from "@/lib/dados/precos";
import { ImportarArtigos, TabelaPrecos } from "@/components/Precos";

export default async function ArtigosDoFornecedor({ params }: PageProps<"/fornecedores/[id]/artigos">) {
  const { id } = await params;
  const s = await exigir("fornecedores", "ver");
  const f = await obterFornecedor(id);
  if (!f) notFound();
  const editar = podeTodos(s, "fornecedores", "editar");
  const [familias, precos, artigos] = await Promise.all([listarFamilias(), listarPrecosFornecedor(id), editar ? listarArtigos({}) : []]);
  return (
    <div className="space-y-4">
      <Link href={`/fornecedores/${id}`} className="text-sm text-brand-ink hover:underline">← {f.nome}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Artigos e preços</h1>
          <p className="text-muted">{f.nome} · {precos.length} {precos.length === 1 ? "artigo com preço" : "artigos com preço"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!!precos.length && <a href={`/fornecedores/${id}/artigos/excel`} download className="btn-sec">Descarregar os artigos com preço</a>}
          <a href={`/fornecedores/${id}/artigos/excel?todos=1`} download className="btn-sec">{f.familias.length ? "Descarregar todos das famílias dele" : "Descarregar todos os artigos"}</a>
        </div>
      </div>
      {editar && <ImportarArtigos fornecedorId={id} familias={familias.filter((x) => x.ativa).map((x) => ({ codigo: x.codigo, nome: x.nome }))} />}
      <section className="cartao">
        <TabelaPrecos fixo={{ fornecedor_id: id }} editar={editar} opcoes={artigos.map((a) => ({ id: a.id, rotulo: `${a.referencia} · ${a.designacao}` }))}
          vazio="Este fornecedor ainda não tem preços."
          familias={familias.map((x) => ({ codigo: x.codigo, nome: x.nome }))}
          linhas={precos.map((p) => ({ id: p.artigo_id, codigo: p.referencia, nome: p.designacao, href: `/artigos/${p.artigo_id}`, familia: p.familia_codigo, unidade: p.unidade, inativo: !p.artigo_ativo,
            referencia_fornecedor: p.referencia_fornecedor, preco: p.preco, desconto_pct: p.desconto_pct, data: p.preco_atualizado_em }))} />
      </section>
    </div>
  );
}
