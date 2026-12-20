import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { lerEstado, listarFamilias } from "@/lib/dados/compras";
import { Chip } from "@/components/Compras";
import { FormFamilia } from "@/components/FormsCompras";

/** PRODUÇÃO > Famílias: agrupam os artigos, os mapas comparativos e os pedidos de cotação aos fornecedores. */
export default async function FamiliasPage({ searchParams }: PageProps<"/familias">) {
  const s = await exigir("encomendas", "ver");
  const sp = await searchParams;
  const estado = lerEstado(sp.estado);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100).toLowerCase() : "";
  const familias = (await listarFamilias(estado)).filter((f) => !q || f.codigo.toLowerCase().includes(q) || f.nome.toLowerCase().includes(q));
  const editar = podeTodos(s, "encomendas", "editar");
  const href = (e: string) => `/familias?${new URLSearchParams(Object.entries({ estado: e === "ativos" ? "" : e, q }).filter(([, v]) => v))}`;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Famílias</h1>
      <p className="text-sm text-muted">Agrupam os artigos e dizem a que fornecedores se pede cotação de quê (na ficha de cada fornecedor).</p>
      <form method="get" className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Pesquisar por código ou nome" className="campo max-w-md" aria-label="Pesquisar" />
        {estado !== "ativos" && <input type="hidden" name="estado" value={estado} />}
        <button className="btn-sec">Pesquisar</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {(["ativos", "inativos", "todos"] as const).map((e) => (
          <Chip key={e} href={href(e)} ativo={estado === e}>{{ ativos: "Ativas", inativos: "Inativas", todos: "Todas" }[e]}</Chip>
        ))}
        <span className="self-center text-sm text-muted">{familias.length} famílias</span>
      </div>
      <div className="cartao space-y-2">
        {familias.map((f) => (
          <div key={f.codigo} className="flex flex-wrap items-center gap-2">
            {editar ? <div className="flex-1"><FormFamilia f={f} /></div>
              : <div className="flex-1"><span className="font-mono">{f.codigo}</span> {f.nome}{!f.ativa && <span className="text-muted"> · inativa</span>}</div>}
            <Link href={`/artigos?familia=${encodeURIComponent(f.codigo)}`} className="text-xs text-brand-ink hover:underline">{f.n_artigos} artigos</Link>
            <span className="text-xs text-muted">· {f.n_fornecedores} fornecedores</span>
          </div>
        ))}
        {!familias.length && <p className="text-sm text-muted">Nenhuma família encontrada.</p>}
      </div>
      {editar && (
        <div className="cartao space-y-2">
          <h2 className="font-semibold">Nova família</h2>
          <FormFamilia />
        </div>
      )}
    </div>
  );
}
