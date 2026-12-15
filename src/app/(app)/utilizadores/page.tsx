import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { dataPt } from "@/lib/tipos";
import { GerirUtilizador } from "@/components/GerirUtilizador";

type Conta = { ultimoAcesso: string | null; confirmado: boolean; bloqueado: boolean };

export default async function UtilizadoresPage() {
  const sessao = await exigirAdmin();
  const supabase = await createClient();
  const admin = createAdminClient();

  const { data } = await supabase
    .from("colaboradores")
    .select("id, nome, email, perfil, ativo, user_id")
    .order("nome");
  const lista = data ?? [];

  // Dados das contas de login (último acesso, bloqueio).
  const contas = new Map<string, Conta>();
  if (admin) {
    const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
    for (const u of users?.users ?? []) {
      contas.set(u.id, {
        ultimoAcesso: u.last_sign_in_at ?? null,
        confirmado: !!u.email_confirmed_at,
        bloqueado: !!u.banned_until && new Date(u.banned_until) > new Date(),
      });
    }
  }

  const total = lista.length;
  const comConta = lista.filter((c) => c.user_id).length;
  const admins = lista.filter((c) => c.perfil === "admin" && c.ativo).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-bold">Utilizadores</h1>
        <Link href="/colaboradores" className="btn-sec">+ Adicionar colaborador</Link>
      </div>

      {!admin && (
        <div className="cartao border-amber-300 bg-amber-50 text-sm text-amber-800">
          Falta a SUPABASE_SECRET_KEY no servidor: não é possível criar contas, mudar passwords nem bloquear acessos.
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <div className="cartao"><p className="text-xs text-slate-500">Colaboradores</p><p className="text-2xl font-bold">{total}</p></div>
        <div className="cartao"><p className="text-xs text-slate-500">Com conta</p><p className="text-2xl font-bold">{comConta}</p></div>
        <div className="cartao"><p className="text-xs text-slate-500">Administradores</p><p className="text-2xl font-bold">{admins}</p></div>
      </div>

      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead>
            <tr><th>Nome</th><th>Email</th><th>Perfil</th><th>Conta</th><th>Último acesso</th><th></th></tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const conta = c.user_id ? contas.get(c.user_id) : undefined;
              const estado = !c.user_id
                ? <span className="text-slate-400">sem conta</span>
                : !c.ativo || conta?.bloqueado
                  ? <span className="text-red-600">desativada</span>
                  : conta && !conta.confirmado
                    ? <span className="text-amber-600">por confirmar</span>
                    : <span className="text-green-700">ativa</span>;
              return (
                <tr key={c.id} className={c.ativo ? "align-top" : "align-top text-slate-400"}>
                  <td>
                    <Link href={`/colaboradores/${c.id}`} className="font-medium text-marca hover:underline">{c.nome}</Link>
                    {c.id === sessao.colaborador.id && <span className="ml-1 text-xs text-slate-500">(você)</span>}
                  </td>
                  <td className="text-xs">{c.email ?? <span className="text-amber-600">sem email</span>}</td>
                  <td className="text-xs">{c.perfil === "admin" ? "Administrador" : "Colaborador"}</td>
                  <td className="text-xs">{estado}</td>
                  <td className="text-xs">{dataPt(conta?.ultimoAcesso, true)}</td>
                  <td className="min-w-64">
                    <GerirUtilizador
                      u={{
                        id: c.id, nome: c.nome, email: c.email, perfil: c.perfil, ativo: c.ativo,
                        temConta: !!c.user_id, proprio: c.id === sessao.colaborador.id,
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
