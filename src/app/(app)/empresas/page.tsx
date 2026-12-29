import Link from "next/link";
import { exigir } from "@/lib/auth";
import { PERFIS, pode, podeTodos, type Perfil } from "@/lib/permissoes";
import { listarEmpresas, trabalhadoresDasEmpresas } from "@/lib/dados/empresas";
import { Cabecalho, Pilula, lerTexto } from "@/components/Campos";

/** QAS > Empresas: a H2P e os subempreiteiros, cada um com os seus trabalhadores, viaturas e ferramentas. */
export default async function EmpresasPage({ searchParams }: PageProps<"/empresas">) {
  const s = await exigir("empresas", "ver");
  const sp = await searchParams;
  const q = lerTexto(sp.q, 60);
  const inativas = sp.inativas === "1";
  const verH2P = podeTodos(s, "trabalhadores", "ver");
  const verFrota = podeTodos(s, "frota", "ver");
  const verFerramentas = podeTodos(s, "equipamentos", "ver");
  const podeAfetar = pode(s, "obras", "editar");
  const juntarDocs = podeTodos(s, "qas", "criar");
  // A pesquisa procura empresas e trabalhadores, por isso filtra-se depois de juntar os dois.
  const todas = await listarEmpresas("subempreiteiro", { inativas });
  const trabs = await trabalhadoresDasEmpresas(todas.filter((e) => !e.e_propria || verH2P).map((e) => e.id));
  const norm = (t: string | null) => (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const tem = (...t: (string | null)[]) => t.some((x) => norm(x).includes(norm(q)));
  const lista = todas.flatMap((e) => {
    const seus = trabs.filter((t) => t.empresa_id === e.id);
    if (!q || tem(e.nome, e.nif, e.localidade)) return [{ e, seus }];
    const achados = seus.filter((t) => tem(t.nome, t.categoria, ...t.viaturas));
    return achados.length ? [{ e, seus: achados }] : [];
  });
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Empresas">
        {verH2P && <Link href="/colaboradores" className="btn-sec">Todos os trabalhadores</Link>}
        {podeTodos(s, "empresas", "criar") && <Link href="/empresas/nova?tipo=subempreiteiro" className="btn">+ Novo subempreiteiro</Link>}
      </Cabecalho>
      <form className="cartao flex flex-wrap items-center gap-3">
        <input name="q" defaultValue={q} placeholder="Empresa, NIF, trabalhador ou matrícula" aria-label="Procurar" className="campo max-w-sm" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="inativas" value="1" defaultChecked={inativas} /> Mostrar inativas</label>
        <button className="btn">Filtrar</button><Link href="/empresas" className="btn-sec">Limpar</Link>
      </form>
      {!lista.length && <div className="cartao text-sm text-muted">Nenhuma empresa encontrada.</div>}
      {lista.map(({ e, seus }) => (
        <details key={e.id} className={`cartao ${e.ativa ? "" : "opacity-60"}`} open={!!q || lista.length === 1}>
          <summary className="cursor-pointer">
            <span className="inline-flex flex-wrap items-center gap-2">
              <span className="font-semibold">{e.nome}</span>
              <span className="text-xs text-muted">{e.e_propria ? "Empresa própria" : "Subempreiteiro"} · NIF {e.nif ?? "—"} · {e.n_trabalhadores} {e.n_trabalhadores === 1 ? "trabalhador" : "trabalhadores"} · {e.n_obras} obras</span>
              {e.docs_expirados > 0 && <Pilula cor="mau">{e.docs_expirados} documentos expirados</Pilula>}
              {e.docs_a_expirar > 0 && <Pilula cor="aviso">{e.docs_a_expirar} a expirar</Pilula>}
            </span>
          </summary>
          <div className="mt-3 space-y-3">
            <Link href={`/empresas/${e.id}`} className="text-sm text-brand-ink hover:underline">Abrir ficha da empresa, documentos e novo trabalhador</Link>
            <Link href={`/empresas/${e.id}#obras`} className="ml-4 text-sm text-brand-ink hover:underline">{podeAfetar ? "Atribuir a obras" : "Ver obras"}</Link>
            {juntarDocs && !e.e_propria && <Link href={`/documentos?para=subempreiteiro:${e.id}`} className="ml-4 text-sm text-brand-ink hover:underline">Juntar documentos da empresa</Link>}
            {seus.length > 0 && (
              <div className="overflow-x-auto">
                <table className="tabela">
                  <thead><tr><th>Trabalhador</th><th>Categoria</th><th>Utilizador da plataforma</th>{verFrota && <th>Viatura</th>}{verFerramentas && <th>Ferramentas</th>}<th>Documentos</th>{juntarDocs && <th />}</tr></thead>
                  <tbody>
                    {seus.map((t) => (
                      <tr key={t.id}>
                        <td><Link href={`/colaboradores/${t.id}`} className="font-medium text-brand-ink hover:underline">{t.nome}</Link></td>
                        <td className="text-xs">{t.categoria ?? "—"}</td>
                        <td className="text-xs">{t.tem_conta ? `Sim · ${PERFIS[t.perfil as Perfil] ?? t.perfil}` : "Não"}</td>
                        {verFrota && <td className="font-mono text-xs">{t.viaturas.join(", ") || "—"}</td>}
                        {verFerramentas && <td className="text-xs">{t.n_ferramentas ? <Link href={`/ferramentas?com=${t.id}`} className="text-brand-ink hover:underline">{t.n_ferramentas}</Link> : "—"}</td>}
                        <td>{t.docs_expirados ? <Pilula cor="mau">{t.docs_expirados} expirados</Pilula> : <span className="text-xs text-muted">Sem expirados</span>}</td>
                        {juntarDocs && <td><Link href={`/documentos?para=trabalhador:${t.id}`} className="whitespace-nowrap text-xs text-brand-ink hover:underline">Juntar documentos</Link></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!seus.length && <p className="text-sm text-muted">{e.e_propria && !verH2P ? "Não tem permissão para ver os trabalhadores da H2P." : "Sem trabalhadores registados."}</p>}
          </div>
        </details>
      ))}
    </div>
  );
}
