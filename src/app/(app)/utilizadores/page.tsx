import Link from "next/link";
import { exigir } from "@/lib/auth";
import { PERFIS } from "@/lib/permissoes";
import { smtpConfigurado } from "@/lib/env";
import { listarUtilizadores } from "@/lib/dados/colaboradores";
import { dataPt } from "@/lib/tipos";
import { GerirUtilizador } from "@/components/GerirUtilizador";

export default async function UtilizadoresPage() {
  const sessao = await exigir("utilizadores", "gerir");
  const lista = await listarUtilizadores();
  const comEmail = smtpConfigurado();

  const total = lista.length;
  const comConta = lista.filter((c) => c.tem_conta).length;
  const admins = lista.filter((c) => c.perfil === "ADMIN" && c.ativo).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-bold">Utilizadores</h1>
        <div className="flex gap-2">
          <Link href="/seguranca" className="btn-sec">Segurança</Link>
          <Link href="/colaboradores" className="btn-sec">+ Adicionar colaborador</Link>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="cartao"><p className="text-xs text-muted">Colaboradores</p><p className="text-2xl font-bold">{total}</p></div>
        <div className="cartao"><p className="text-xs text-muted">Com conta</p><p className="text-2xl font-bold">{comConta}</p></div>
        <div className="cartao"><p className="text-xs text-muted">ADMIN</p><p className="text-2xl font-bold">{admins}</p></div>
      </div>

      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead>
            <tr><th>Nome</th><th>Email</th><th>Perfil</th><th>Conta</th><th>Último acesso</th><th></th></tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const estado = !c.tem_conta
                ? <span className="text-muted/70">sem conta</span>
                : !c.ativo
                  ? <span className="text-negative">desativada</span>
                  : c.bloqueada
                    ? <span className="text-warning">bloqueada (tentativas)</span>
                    : <span className="text-positive">ativa</span>;
              return (
                <tr key={c.id} className={c.ativo ? "align-top" : "align-top text-muted/70"}>
                  <td>
                    <Link href={`/colaboradores/${c.id}`} className="font-medium text-brand-ink hover:underline">{c.nome}</Link>
                    {c.id === sessao.colaborador.id && <span className="ml-1 text-xs text-muted">(você)</span>}
                  </td>
                  <td className="text-xs">{c.email ?? <span className="text-warning">sem email</span>}</td>
                  <td className="text-xs">{PERFIS[c.perfil]}</td>
                  <td className="text-xs">{estado}</td>
                  <td className="text-xs">{dataPt(c.ultimo_acesso, true)}</td>
                  <td className="min-w-64">
                    <GerirUtilizador
                      comEmail={comEmail}
                      podeLink={sessao.colaborador.perfil === "ADMIN"}
                      u={{
                        id: c.id, nome: c.nome, email: c.email, perfil: c.perfil, ativo: c.ativo, temConta: c.tem_conta,
                        bloqueada: c.bloqueada, sessoes: c.sessoes_ativas, proprio: c.id === sessao.colaborador.id,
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
