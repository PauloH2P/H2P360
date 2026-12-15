import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dataPt } from "@/lib/tipos";
import { FormAcesso, FormColaborador } from "@/components/FormColaborador";
import { FormMovimento } from "@/components/FormMovimento";

export default async function ColaboradorPage({ params }: PageProps<"/colaboradores/[id]">) {
  const { id } = await params;
  await exigirAdmin();
  const supabase = await createClient();
  const [{ data: c }, { data: ferramentas }, { data: colaboradores }, { data: viaturas }] = await Promise.all([
    supabase.from("colaboradores").select("*").eq("id", id).maybeSingle(),
    supabase.from("ferramentas").select("id, n_inventario, marca, nome, categoria, n_serie, atribuida_em").eq("colaborador_id", id).order("n_inventario"),
    supabase.rpc("lista_colaboradores"),
    supabase.from("viaturas").select("id, matricula, marca, modelo").eq("colaborador_id", id),
  ]);
  if (!c) notFound();

  return (
    <div className="space-y-4">
      <Link href="/colaboradores" className="text-sm text-marca hover:underline">← Colaboradores</Link>
      <h1 className="text-2xl font-bold">{c.nome}</h1>

      {!!viaturas?.length && (
        <div className="cartao">
          <h2 className="mb-2 font-semibold">Viatura</h2>
          <ul className="text-sm">
            {viaturas.map((v) => (
              <li key={v.id}>
                <Link href={`/viaturas/${v.id}`} className="font-mono text-marca hover:underline">{v.matricula}</Link> · {v.marca} {v.modelo}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="cartao">
        <h2 className="mb-3 font-semibold">Ferramentas consigo ({ferramentas?.length ?? 0})</h2>
        {!ferramentas?.length ? (
          <p className="text-sm text-slate-500">Nenhuma ferramenta atribuída.</p>
        ) : (
          <table className="tabela">
            <thead><tr><th>N.º</th><th>Ferramenta</th><th>Categoria</th><th>Desde</th><th>Transferir</th></tr></thead>
            <tbody>
              {ferramentas.map((f) => (
                <tr key={f.id}>
                  <td className="font-mono text-xs">{f.n_inventario}</td>
                  <td><Link href={`/ferramentas/${f.id}`} className="text-marca hover:underline">{f.marca} {f.nome}</Link></td>
                  <td className="text-xs">{f.categoria}</td>
                  <td className="text-xs">{dataPt(f.atribuida_em)}</td>
                  <td className="min-w-56"><FormMovimento ferramentaId={f.id} atualId={id} colaboradores={(colaboradores ?? []) as { id: string; nome: string }[]} compacto /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="cartao">
        <h2 className="mb-3 font-semibold">Dados</h2>
        <FormColaborador c={c} />
      </div>

      <div className="cartao">
        <h2 className="mb-1 font-semibold">Acesso à app</h2>
        {c.user_id ? (
          <p className="text-sm text-green-700">Tem conta criada.</p>
        ) : c.email ? (
          <>
            <p className="mb-3 text-sm text-slate-500">
              Ainda sem conta. O colaborador pode usar “Primeiro acesso” com {c.email}, ou crie já uma password inicial:
            </p>
            <FormAcesso email={c.email} />
          </>
        ) : (
          <p className="text-sm text-amber-700">Adicione um email para este colaborador poder entrar na app.</p>
        )}
      </div>
    </div>
  );
}
