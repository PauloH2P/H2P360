import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listaColaboradores, obterColaborador } from "@/lib/dados/colaboradores";
import { ferramentasDoColaborador } from "@/lib/dados/ferramentas";
import { viaturasDoColaborador } from "@/lib/dados/viaturas";
import { dataPt } from "@/lib/tipos";
import { FormColaborador } from "@/components/FormColaborador";
import { FormMovimento } from "@/components/FormMovimento";

export default async function ColaboradorPage({ params }: PageProps<"/colaboradores/[id]">) {
  const { id } = await params;
  const s = await exigir("utilizadores", "ver");
  const gerir = podeTodos(s, "utilizadores", "gerir");
  const moverFerramentas = podeTodos(s, "equipamentos", "editar");
  const c = await obterColaborador(id);
  if (!c) notFound();
  const [ferramentas, colaboradores, viaturas] = await Promise.all([
    ferramentasDoColaborador(id), listaColaboradores(), viaturasDoColaborador(id),
  ]);

  return (
    <div className="space-y-4">
      <Link href="/colaboradores" className="text-sm text-brand-ink hover:underline">← Colaboradores</Link>
      <h1 className="text-2xl font-bold">{c.nome}</h1>

      {!!viaturas?.length && (
        <div className="cartao">
          <h2 className="mb-2 font-semibold">Viatura</h2>
          <ul className="text-sm">
            {viaturas.map((v) => (
              <li key={v.id}>
                <Link href={`/viaturas/${v.id}`} className="font-mono text-brand-ink hover:underline">{v.matricula}</Link> · {v.marca} {v.modelo}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="cartao">
        <h2 className="mb-3 font-semibold">Ferramentas consigo ({ferramentas?.length ?? 0})</h2>
        {!ferramentas?.length ? (
          <p className="text-sm text-muted">Nenhuma ferramenta atribuída.</p>
        ) : (
          <table className="tabela">
            <thead><tr><th>N.º</th><th>Ferramenta</th><th>Categoria</th><th>Desde</th>{moverFerramentas && <th>Transferir</th>}</tr></thead>
            <tbody>
              {ferramentas.map((f) => (
                <tr key={f.id}>
                  <td className="font-mono text-xs">{f.n_inventario}</td>
                  <td><Link href={`/ferramentas/${f.id}`} className="text-brand-ink hover:underline">{f.marca} {f.nome}</Link></td>
                  <td className="text-xs">{f.categoria}</td>
                  <td className="text-xs">{dataPt(f.atribuida_em)}</td>
                  {moverFerramentas && <td className="min-w-56"><FormMovimento ferramentaId={f.id} atualId={id} colaboradores={colaboradores} compacto /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {gerir && <div className="cartao">
        <h2 className="mb-3 font-semibold">Dados</h2>
        <FormColaborador c={c} />
      </div>}

      {gerir && <div className="cartao">
        <h2 className="mb-1 font-semibold">Acesso à app</h2>
        {c.tem_conta ? (
          <p className="text-sm text-positive">Tem conta criada. Gerir acesso em <Link href="/utilizadores" className="underline">Utilizadores</Link>.</p>
        ) : c.email ? (
          <p className="text-sm text-muted">
            Ainda sem conta. O colaborador pode usar “Primeiro acesso” com {c.email}, ou gere um link em{" "}
            <Link href="/utilizadores" className="text-brand-ink underline">Utilizadores</Link>.
          </p>
        ) : (
          <p className="text-sm text-brand-ink">Adicione um email para este colaborador poder entrar na app.</p>
        )}
      </div>}
    </div>
  );
}
