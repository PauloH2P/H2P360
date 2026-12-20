import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarArtigos, listarFamilias } from "@/lib/dados/compras";
import { euro } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { Chip } from "@/components/Compras";
import { FormFamilia } from "@/components/FormsCompras";

export default async function ArtigosPage({ searchParams }: PageProps<"/artigos">) {
  const s = await exigir("encomendas", "ver");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const familia = typeof sp.familia === "string" ? sp.familia : "";
  const semPreco = sp.sem_preco === "1";
  const [lista, familias] = await Promise.all([listarArtigos({ q, familia, semPreco }), listarFamilias()]);
  const editar = podeTodos(s, "encomendas", "editar");
  const qs = (m: Record<string, string>) => new URLSearchParams(Object.entries({ q, familia, sem_preco: semPreco ? "1" : "", ...m }).filter(([, v]) => v)).toString();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Artigos</h1>
        {podeTodos(s, "encomendas", "criar") && <Link href="/artigos/novo" className="btn">+ Novo artigo</Link>}
      </div>
      <form method="get" className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Procurar por referência ou designação" className="campo max-w-md" aria-label="Procurar" />
        <select name="familia" defaultValue={familia} className="campo w-56" aria-label="Família">
          <option value="">Todas as famílias</option>
          {familias.map((f) => <option key={f.codigo} value={f.codigo}>{f.codigo} · {f.nome}</option>)}
        </select>
        {semPreco && <input type="hidden" name="sem_preco" value="1" />}
        <button className="btn-sec">Procurar</button>
      </form>
      <div className="flex flex-wrap gap-2">
        <Chip href={`/artigos?${qs({ sem_preco: semPreco ? "" : "1" })}`} ativo={semPreco}>Sem preço de custo</Chip>
        <span className="self-center text-sm text-muted">{lista.length} artigos</span>
      </div>

      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Referência</th><th>Designação</th><th>Família</th><th>Un.</th><th className="text-right">Preço custo</th><th>Atualizado</th><th>Requisições</th></tr></thead>
          <tbody>
            {lista.map((a) => (
              <tr key={a.id} className="hover:bg-brand-tint/40">
                <td className="whitespace-nowrap"><Link href={`/artigos/${a.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{a.referencia}</Link></td>
                <td className="min-w-64">{a.designacao}</td>
                <td className="font-mono text-xs">{a.familia_codigo ?? "—"}</td>
                <td className="text-xs">{a.unidade}</td>
                <td className={`whitespace-nowrap text-right tabular-nums ${!a.preco_custo ? "text-negative" : ""}`}>{a.preco_custo ? euro(a.preco_custo, 2) : "sem preço"}</td>
                <td className="whitespace-nowrap text-xs">{dataPt(a.preco_atualizado_em)}</td>
                <td className="text-xs">{a.visivel_app ? "Visível" : <span className="text-muted">Escondido</span>}</td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={7} className="text-center text-sm text-muted">Nenhum artigo encontrado.</td></tr>}
          </tbody>
        </table>
      </div>

      <section className="cartao space-y-3">
        <h2 className="font-semibold">Famílias</h2>
        <p className="text-sm text-muted">Agrupam os artigos e dizem que fornecedores pedem cotação de quê (na ficha de cada fornecedor).</p>
        {editar ? (
          <div className="space-y-2">
            {familias.map((f) => (
              <div key={f.codigo} className="flex flex-wrap items-center gap-2">
                <div className="flex-1"><FormFamilia f={f} /></div>
                <span className="text-xs text-muted">{f.n_artigos} artigos · {f.n_fornecedores} fornecedores</span>
              </div>
            ))}
            <div className="border-t border-line pt-3"><FormFamilia /></div>
          </div>
        ) : (
          <ul className="text-sm">{familias.map((f) => <li key={f.codigo}><span className="font-mono">{f.codigo}</span> {f.nome} <span className="text-muted">({f.n_artigos})</span></li>)}</ul>
        )}
      </section>
    </div>
  );
}
