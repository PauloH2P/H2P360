import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarFamilias, listarFornecedores } from "@/lib/dados/compras";
import { TIPOS_FORNECEDOR, eTipoFornecedor, nomesTiposFornecedor } from "@/lib/compras";
import { Chip } from "@/components/Compras";
import { FormTiposFornecedores, MarcarTodos } from "@/components/FormsCompras";

export default async function FornecedoresPage({ searchParams }: PageProps<"/fornecedores">) {
  const s = await exigir("fornecedores", "ver");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const familia = typeof sp.familia === "string" ? sp.familia : "";
  const tipo = sp.tipo === "sem" || eTipoFornecedor(sp.tipo) ? sp.tipo : undefined;
  const editar = podeTodos(s, "fornecedores", "editar");
  const semEmail = sp.sem_email === "1";
  const inativos = sp.inativos === "1";
  const [lista, familias] = await Promise.all([listarFornecedores({ q, familia, tipo, semEmail, inativos }), listarFamilias()]);
  const qs = (m: Record<string, string>) => new URLSearchParams(Object.entries({ q, familia, tipo: tipo ?? "", sem_email: semEmail ? "1" : "", inativos: inativos ? "1" : "", ...m }).filter(([, v]) => v)).toString();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Fornecedores</h1>
        {podeTodos(s, "fornecedores", "criar") && <Link href="/fornecedores/novo" className="btn">+ Novo fornecedor</Link>}
      </div>
      <form method="get" className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Procurar por nome, NIF, n.º ERP ou email" className="campo max-w-md" aria-label="Procurar" />
        <select name="familia" defaultValue={familia} className="campo w-56" aria-label="Família">
          <option value="">Todas as famílias</option>
          {familias.map((f) => <option key={f.codigo} value={f.codigo}>{f.codigo} · {f.nome}</option>)}
        </select>
        <select name="tipo" defaultValue={tipo ?? ""} className="campo w-44" aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {Object.entries(TIPOS_FORNECEDOR).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          <option value="sem">Sem tipo</option>
        </select>
        {semEmail && <input type="hidden" name="sem_email" value="1" />}
        <button className="btn-sec">Procurar</button>
      </form>
      <div className="flex flex-wrap gap-2">
        <Chip href={`/fornecedores?${qs({ sem_email: semEmail ? "" : "1" })}`} ativo={semEmail}>Sem email</Chip>
        <Chip href={`/fornecedores?${qs({ inativos: inativos ? "" : "1" })}`} ativo={inativos}>Incluir inativos</Chip>
        <span className="self-center text-sm text-muted">{lista.length} fornecedores</span>
      </div>

      {editar && <FormTiposFornecedores />}
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr>{editar && <th className="w-8"><MarcarTodos key={qs({})} /></th>}<th>Nome</th><th>NIF</th><th>Email</th><th>Telemóvel</th><th>Localidade</th><th>Tipo</th><th>Famílias</th><th className="text-right">Encomendas</th></tr></thead>
          <tbody>
            {lista.map((f) => (
              <tr key={f.id} className={`hover:bg-brand-tint/40 ${f.ativo ? "" : "text-muted"}`}>
                {editar && <td><input type="checkbox" name="ids" value={f.id} form="marcar-tipos" aria-label={`Marcar ${f.nome}`} /></td>}
                <td className="min-w-56"><Link href={`/fornecedores/${f.id}`} className="font-semibold text-brand-ink hover:underline">{f.nome}</Link>
                  {f.codigo_erp && <span className="ml-1 font-mono text-xs text-muted">#{f.codigo_erp}</span>}</td>
                <td className="font-mono text-xs">{f.nif ?? "—"}</td>
                <td className="text-xs">{f.email ?? <span className="rounded-full bg-warning-tint px-2 py-0.5 text-warning">sem email</span>}</td>
                <td className="whitespace-nowrap text-xs">{f.telemovel ?? "—"}</td>
                <td className="text-xs">{f.localidade ?? "—"}</td>
                <td className="text-xs">{nomesTiposFornecedor(f.tipos) || "—"}</td>
                <td className="text-xs">{f.familias.join(", ") || "—"}</td>
                <td className="text-right tabular-nums">{f.n_encomendas}</td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={editar ? 9 : 8} className="text-center text-sm text-muted">Nenhum fornecedor encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
