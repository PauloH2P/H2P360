import Link from "next/link";
import { exigir } from "@/lib/auth";
import { PERFIS, podeTodos } from "@/lib/permissoes";
import { listarColaboradores } from "@/lib/dados/colaboradores";
import { empresasDeTrabalhadores } from "@/lib/dados/empresas";
import { FormColaborador, FormMudarEmpresa } from "@/components/FormColaborador";

/** Lista única de trabalhadores: os da H2P e os dos subempreiteiros. */
export default async function TrabalhadoresPage({ searchParams }: PageProps<"/colaboradores">) {
  const s = await exigir("utilizadores", "ver");
  const gerir = podeTodos(s, "utilizadores", "gerir");
  const sp = await searchParams;
  const empresas = await empresasDeTrabalhadores();
  const filtro = typeof sp.empresa === "string" && empresas.some((e) => e.id === sp.empresa) ? sp.empresa : undefined;
  const lista = await listarColaboradores({ empresaId: filtro });
  const chip = (ativo: boolean) => `rounded-full px-3 py-1 ${ativo ? "bg-brand text-ink font-semibold" : "bg-surface-200 border border-line-strong"}`;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Trabalhadores</h1>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/colaboradores" className={chip(!filtro)}>Todos</Link>
        {empresas.map((e) => <Link key={e.id} href={`/colaboradores?empresa=${e.id}`} className={chip(filtro === e.id)}>{e.e_propria ? "H2P" : e.nome}</Link>)}
      </div>
      {gerir && (
        <div className="cartao space-y-1">
          <FormMudarEmpresa empresas={empresas} />
          <p className="text-xs text-muted">Marque os trabalhadores na lista. A outra empresa tem de existir em Subempreiteiros.</p>
        </div>
      )}
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr>{gerir && <th className="w-8"><span className="sr-only">Marcar</span></th>}<th>Nome</th><th>Empresa</th><th>Categoria</th><th>Perfil</th><th>Acesso</th><th className="text-right">Ferramentas</th><th className="text-right">Viaturas</th></tr></thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} className={c.ativo ? "hover:bg-brand-tint/40" : "text-muted/70"}>
                {gerir && <td><input type="checkbox" name="ids" value={c.id} form="mudar-empresa" aria-label={`Marcar ${c.nome}`} /></td>}
                <td><Link href={`/colaboradores/${c.id}`} className="font-medium text-brand-ink hover:underline">{c.nome}</Link>{!c.ativo && " (inativo)"}</td>
                <td className="text-xs">{c.empresa_propria ? "H2P" : <Link href={`/empresas/${c.empresa_id}`} className="hover:underline">{c.empresa}</Link>}</td>
                <td className="text-xs">{c.categoria ?? "—"}</td>
                <td className="text-xs">{PERFIS[c.perfil]}</td>
                <td className="text-xs">{c.tem_conta ? "✓ com conta" : c.email ? "—" : <span className="text-muted">sem email</span>}</td>
                <td className="text-right tabular-nums">{c.n_ferramentas}</td>
                <td className="text-right tabular-nums">{c.n_viaturas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {gerir && <div className="cartao">
        <h2 className="mb-3 font-semibold">Adicionar trabalhador</h2>
        <FormColaborador empresas={empresas} c={filtro ? { empresa_id: filtro } : {}} />
        <p className="mt-3 text-xs text-muted">
          Qualquer trabalhador, da H2P ou de um subempreiteiro, pode ter acesso à app: com email registado, dê acesso em Utilizadores
          (link para definir a password) ou o trabalhador usa “Primeiro acesso” no ecrã de login.
        </p>
      </div>}
    </div>
  );
}
