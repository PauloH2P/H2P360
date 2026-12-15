import Link from "next/link";
import { getSessao } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ESTADOS, dataPt } from "@/lib/tipos";
import { FormMovimento } from "@/components/FormMovimento";

type Ferramenta = {
  id: string;
  n_inventario: string | null;
  nome: string;
  categoria: string | null;
  marca: string | null;
  n_serie: string | null;
  estado: string;
  atribuida_em: string | null;
  colaborador: { id: string; nome: string } | null;
};

export default async function FerramentasPage({ searchParams }: PageProps<"/ferramentas">) {
  const s = await getSessao();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const categoria = typeof sp.categoria === "string" ? sp.categoria : "";
  const com = typeof sp.com === "string" ? sp.com : "";

  const supabase = await createClient();
  let consulta = supabase
    .from("ferramentas")
    .select("id, n_inventario, nome, categoria, marca, n_serie, estado, atribuida_em, colaborador:colaboradores(id, nome)")
    .order("n_inventario");

  if (!s.admin) consulta = consulta.eq("colaborador_id", s.colaborador.id);
  if (q) {
    const t = q.replace(/[%,()]/g, " ");
    consulta = consulta.or(`nome.ilike.%${t}%,n_inventario.ilike.%${t}%,n_serie.ilike.%${t}%,ref_produto.ilike.%${t}%`);
  }
  if (categoria) consulta = consulta.eq("categoria", categoria);
  if (com === "armazem") consulta = consulta.is("colaborador_id", null);
  else if (com) consulta = consulta.eq("colaborador_id", com);

  const [{ data: ferramentas, error }, { data: colaboradores }, { data: cats }] = await Promise.all([
    consulta.returns<Ferramenta[]>(),
    supabase.rpc("lista_colaboradores"),
    s.admin ? supabase.from("ferramentas").select("categoria") : Promise.resolve({ data: [] as { categoria: string | null }[] }),
  ]);
  const categorias = [...new Set((cats ?? []).map((c) => c.categoria).filter(Boolean))].sort() as string[];
  const lista = ferramentas ?? [];
  const outros = (colaboradores ?? []) as { id: string; nome: string }[];

  if (!s.admin) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">As minhas ferramentas</h1>
        <p className="text-sm text-slate-500">
          Tem {lista.length} {lista.length === 1 ? "ferramenta" : "ferramentas"} consigo. Para passar uma
          ferramenta a um colega ou devolvê-la ao armazém, escolha o destino e carregue em Transferir.
        </p>
        {lista.length === 0 && <div className="cartao text-sm text-slate-500">Não tem ferramentas atribuídas.</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          {lista.map((f) => (
            <div key={f.id} className="cartao space-y-3">
              <div>
                <div className="text-xs text-slate-500">N.º {f.n_inventario} · {f.categoria}</div>
                <Link href={`/ferramentas/${f.id}`} className="font-semibold hover:underline">
                  {f.marca} {f.nome}
                </Link>
                <div className="text-xs text-slate-500">Série {f.n_serie ?? "—"} · consigo desde {dataPt(f.atribuida_em)}</div>
              </div>
              <FormMovimento ferramentaId={f.id} atualId={s.colaborador.id} colaboradores={outros} compacto />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const emArmazem = lista.filter((f) => !f.colaborador).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Ferramentas</h1>
        <Link href="/ferramentas/nova" className="btn">+ Nova ferramenta</Link>
      </div>

      <form className="cartao grid gap-3 sm:grid-cols-4">
        <input name="q" defaultValue={q} placeholder="Pesquisar nome, n.º, série…" className="campo sm:col-span-2" />
        <select name="categoria" defaultValue={categoria} className="campo" aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {categorias.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select name="com" defaultValue={com} className="campo" aria-label="Quem tem">
          <option value="">Todos</option>
          <option value="armazem">Em armazém</option>
          {outros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <div className="flex gap-2 sm:col-span-4">
          <button className="btn">Filtrar</button>
          <Link href="/ferramentas" className="btn-sec">Limpar</Link>
        </div>
      </form>

      <p className="text-sm text-slate-500">
        {lista.length} ferramentas · {lista.length - emArmazem} com colaboradores · {emArmazem} em armazém
      </p>
      {error && <p className="text-sm text-red-600">{error.message}</p>}

      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead>
            <tr>
              <th>N.º</th><th>Ferramenta</th><th>Categoria</th><th>Série</th><th>Estado</th><th>Quem tem</th><th>Transferir</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((f) => (
              <tr key={f.id} className="hover:bg-slate-50">
                <td className="font-mono text-xs">{f.n_inventario}</td>
                <td><Link href={`/ferramentas/${f.id}`} className="font-medium text-marca hover:underline">{f.marca} {f.nome}</Link></td>
                <td className="text-xs">{f.categoria}</td>
                <td className="font-mono text-xs">{f.n_serie ?? "—"}</td>
                <td className="text-xs">{ESTADOS[f.estado] ?? f.estado}</td>
                <td>
                  {f.colaborador ? (
                    <Link href={`/colaboradores/${f.colaborador.id}`} className="hover:underline">{f.colaborador.nome}</Link>
                  ) : (
                    <span className="text-slate-400">Armazém</span>
                  )}
                </td>
                <td className="min-w-56">
                  <FormMovimento ferramentaId={f.id} atualId={f.colaborador?.id ?? null} colaboradores={outros} compacto />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
