import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { FormColaborador } from "@/components/FormColaborador";

export default async function ColaboradoresPage() {
  await exigirAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("colaboradores")
    .select("id, nome, email, perfil, ativo, user_id, ferramentas(count)")
    .order("nome");
  const lista = (data ?? []) as unknown as {
    id: string; nome: string; email: string | null; perfil: string; ativo: boolean; user_id: string | null;
    ferramentas: { count: number }[];
  }[];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Colaboradores</h1>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Nome</th><th>Email</th><th>Perfil</th><th>Acesso</th><th>Ferramentas</th></tr></thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} className={c.ativo ? "hover:bg-slate-50" : "text-slate-400"}>
                <td><Link href={`/colaboradores/${c.id}`} className="font-medium text-marca hover:underline">{c.nome}</Link>{!c.ativo && " (inativo)"}</td>
                <td className="text-xs">{c.email ?? <span className="text-amber-600">sem email</span>}</td>
                <td className="text-xs">{c.perfil === "admin" ? "Administrador" : "Colaborador"}</td>
                <td className="text-xs">{c.user_id ? "✓ com conta" : "—"}</td>
                <td>{c.ferramentas?.[0]?.count ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="cartao">
        <h2 className="mb-3 font-semibold">Adicionar colaborador</h2>
        <FormColaborador />
        <p className="mt-3 text-xs text-slate-500">
          Com email registado, o colaborador pode criar a password em “Primeiro acesso”, no ecrã de login.
        </p>
      </div>
    </div>
  );
}
