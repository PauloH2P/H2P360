import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { lerEstado, listarArtigos, listarFamilias } from "@/lib/dados/compras";
import { euro } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { melhoresPrecos } from "@/lib/dados/precos";
import { Chip } from "@/components/Compras";
import { ImportarArtigos } from "@/components/Precos";

export default async function ArtigosPage({ searchParams }: PageProps<"/artigos">) {
  const s = await exigir("artigos", "ver");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const familia = typeof sp.familia === "string" ? sp.familia : "";
  const semPreco = sp.sem_preco === "1";
  const estado = lerEstado(sp.estado);
  const verPrecos = podeTodos(s, "fornecedores", "ver");
  const [lista, familias, melhores] = await Promise.all([listarArtigos({ q, familia, semPreco, estado }), listarFamilias(), verPrecos ? melhoresPrecos() : new Map<string, { n: number; liquido: number; fornecedor: string }>()]);
  const qs = (m: Record<string, string>) => new URLSearchParams(Object.entries({ q, familia, sem_preco: semPreco ? "1" : "", estado: estado === "ativos" ? "" : estado, ...m }).filter(([, v]) => v)).toString();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Artigos</h1>
        <div className="flex flex-wrap gap-2">
          <a href="/artigos/excel" download className="btn-sec">Descarregar Excel</a>
          {podeTodos(s, "artigos", "criar") && <Link href="/artigos/novo" className="btn">+ Novo artigo</Link>}
        </div>
      </div>
      {podeTodos(s, "artigos", "criar") && podeTodos(s, "artigos", "editar") && <ImportarArtigos />}
      <form method="get" className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Procurar por referência ou designação" className="campo max-w-md" aria-label="Procurar" />
        <select name="familia" defaultValue={familia} className="campo w-56" aria-label="Família">
          <option value="">Todas as famílias</option>
          {familias.map((f) => <option key={f.codigo} value={f.codigo}>{f.codigo} · {f.nome}</option>)}
        </select>
        {semPreco && <input type="hidden" name="sem_preco" value="1" />}
        {estado !== "ativos" && <input type="hidden" name="estado" value={estado} />}
        <button className="btn-sec">Procurar</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {(["ativos", "inativos", "todos"] as const).map((e) => (
          <Chip key={e} href={`/artigos?${qs({ estado: e === "ativos" ? "" : e })}`} ativo={estado === e}>{{ ativos: "Ativos", inativos: "Inativos", todos: "Todos" }[e]}</Chip>
        ))}
        <Chip href={`/artigos?${qs({ sem_preco: semPreco ? "" : "1" })}`} ativo={semPreco}>Sem preço de custo</Chip>
        <span className="self-center text-sm text-muted">{lista.length} artigos</span>
      </div>

      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Referência</th><th>Designação</th><th>Família</th><th>Marca</th><th>Un.</th><th className="text-right">Últ. preço custo</th><th className="text-right">Preço 1</th>{verPrecos && <th>Fornecedor mais barato</th>}<th>Atualizado</th><th>Requisições</th></tr></thead>
          <tbody>
            {lista.map((a) => (
              <tr key={a.id} className="hover:bg-brand-tint/40">
                <td className="whitespace-nowrap"><Link href={`/artigos/${a.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{a.referencia}</Link></td>
                <td className="min-w-64">{a.designacao}</td>
                <td className="font-mono text-xs">{a.familia_codigo ?? "—"}</td>
                <td className="text-xs">{a.marca ?? ""}</td>
                <td className="text-xs">{a.unidade}</td>
                <td className={`whitespace-nowrap text-right tabular-nums ${!a.preco_custo ? "text-negative" : ""}`}>{a.preco_custo ? euro(a.preco_custo, 2) : "sem preço"}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{a.preco1 != null ? euro(a.preco1, 2) : ""}</td>
                {verPrecos && <td className="text-xs">{melhores.has(a.id) ? <><strong className="tabular-nums">{euro(melhores.get(a.id)!.liquido, 2)}</strong> {melhores.get(a.id)!.fornecedor}{melhores.get(a.id)!.n > 1 && <span className="text-muted"> · {melhores.get(a.id)!.n} fornecedores</span>}</> : "—"}</td>}
                <td className="whitespace-nowrap text-xs">{dataPt(a.preco_atualizado_em)}</td>
                <td className="text-xs">{!a.ativo ? <span className="text-muted">Inativo</span> : a.visivel_app ? "Visível" : <span className="text-muted">Escondido</span>}</td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={verPrecos ? 10 : 9} className="text-center text-sm text-muted">Nenhum artigo encontrado.</td></tr>}
          </tbody>
        </table>
      </div>

      <p className="text-sm text-muted">As famílias editam-se em <Link href="/familias" className="text-brand-ink hover:underline">Famílias</Link> e as unidades em <Link href="/unidades-medida" className="text-brand-ink hover:underline">Unidades de medida</Link>.</p>
    </div>
  );
}
