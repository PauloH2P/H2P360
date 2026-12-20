import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { lerEstado } from "@/lib/dados/compras";
import { listarMoradas } from "@/lib/dados/tabelas";
import { Chip } from "@/components/Compras";

/** PRODUÇÃO > Moradas de descarga: onde os fornecedores entregam (estaleiros, armazém, obras). */
export default async function MoradasPage({ searchParams }: PageProps<"/moradas">) {
  const s = await exigir("encomendas", "ver");
  const sp = await searchParams;
  const estado = lerEstado(sp.estado);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const lista = await listarMoradas({ q, estado });
  const href = (e: string) => `/moradas?${new URLSearchParams(Object.entries({ estado: e === "ativos" ? "" : e, q }).filter(([, v]) => v))}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Moradas de carga e descarga</h1>
        {podeTodos(s, "encomendas", "criar") && <Link href="/moradas/nova" className="btn">+ Nova morada</Link>}
      </div>
      <form method="get" className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Pesquisar por descrição, morada, localidade, contacto ou obra" className="campo max-w-md" aria-label="Pesquisar" />
        {estado !== "ativos" && <input type="hidden" name="estado" value={estado} />}
        <button className="btn-sec">Pesquisar</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {(["ativos", "inativos", "todos"] as const).map((e) => (
          <Chip key={e} href={href(e)} ativo={estado === e}>{{ ativos: "Ativas", inativos: "Inativas", todos: "Todas" }[e]}</Chip>
        ))}
        <span className="self-center text-sm text-muted">{lista.length} moradas</span>
      </div>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Descrição</th><th>Morada</th><th>Localidade</th><th>Contacto</th><th>Obra</th></tr></thead>
          <tbody>
            {lista.map((m) => (
              <tr key={m.id} className="hover:bg-brand-tint/40">
                <td><Link href={`/moradas/${m.id}`} className="font-semibold text-brand-ink hover:underline">{m.descricao}</Link>{!m.ativo && <span className="text-xs text-muted"> · inativa</span>}</td>
                <td className="text-sm">{m.morada ?? ""}</td>
                <td className="whitespace-nowrap text-sm">{[m.codigo_postal, m.localidade].filter(Boolean).join(" ")}</td>
                <td className="text-sm">{[m.contacto, m.telemovel].filter(Boolean).join(" · ")}</td>
                <td className="font-mono text-xs">{m.obra_codigo ?? ""}</td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={5} className="text-center text-sm text-muted">Nenhuma morada encontrada.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
