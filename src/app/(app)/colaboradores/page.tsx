import Link from "next/link";
import { exigir } from "@/lib/auth";
import { PERFIS, podeTodos } from "@/lib/permissoes";
import { listarColaboradores } from "@/lib/dados/colaboradores";
import { FormColaborador } from "@/components/FormColaborador";

export default async function ColaboradoresPage() {
  const s = await exigir("utilizadores", "ver");
  const gerir = podeTodos(s, "utilizadores", "gerir");
  const lista = await listarColaboradores();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Colaboradores</h1>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Nome</th><th>Email</th><th>Perfil</th><th>Acesso</th><th>Ferramentas</th></tr></thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} className={c.ativo ? "hover:bg-brand-tint/40" : "text-muted/70"}>
                <td><Link href={`/colaboradores/${c.id}`} className="font-medium text-brand-ink hover:underline">{c.nome}</Link>{!c.ativo && " (inativo)"}</td>
                <td className="text-xs">{c.email ?? <span className="text-brand-ink">sem email</span>}</td>
                <td className="text-xs">{PERFIS[c.perfil]}</td>
                <td className="text-xs">{c.tem_conta ? "✓ com conta" : "—"}</td>
                <td>{c.n_ferramentas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {gerir && <div className="cartao">
        <h2 className="mb-3 font-semibold">Adicionar colaborador</h2>
        <FormColaborador />
        <p className="mt-3 text-xs text-muted">
          Com email registado, dê acesso em Utilizadores (link para definir a password) ou o colaborador usa “Primeiro acesso” no ecrã de login.
        </p>
      </div>}
    </div>
  );
}
