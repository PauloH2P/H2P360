import Link from "next/link";
import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { listarCategorias, listarFerramentas } from "@/lib/dados/ferramentas";
import { linkDoMenu } from "@/lib/dados/pastas";
import { ESTADOS, dataPt } from "@/lib/tipos";
import { FormMovimento } from "@/components/FormMovimento";

export default async function FerramentasPage({ searchParams }: PageProps<"/ferramentas">) {
  const s = await exigir("equipamentos", "ver", "proprio");
  const todas = podeTodos(s, "equipamentos", "ver");
  const podeMoverTodas = podeTodos(s, "equipamentos", "editar");
  const podeMoverMinhas = pode(s, "equipamentos", "editar", s.colaborador.id);
  const verColaborador = podeTodos(s, "trabalhadores", "ver");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const categoria = typeof sp.categoria === "string" ? sp.categoria.slice(0, 100) : "";
  const comBruto = typeof sp.com === "string" ? sp.com : "";
  const com = comBruto === "armazem" || /^[0-9a-f-]{36}$/i.test(comBruto) ? comBruto : "";

  const [lista, outros, categorias] = await Promise.all([
    listarFerramentas(
      todas
        ? { q, categoria, armazem: com === "armazem", colaboradorId: com && com !== "armazem" ? com : null }
        : { colaboradorId: s.colaborador.id },
    ),
    listaColaboradores(),
    todas ? listarCategorias() : Promise.resolve([] as string[]),
  ]);

  if (!todas) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">As minhas ferramentas</h1>
          <Link href="/ler-qr" className="btn-sec">Ler QR code</Link>
        </div>
        <p className="text-sm text-muted">
          Tem {lista.length} {lista.length === 1 ? "ferramenta" : "ferramentas"} consigo.
          {podeMoverMinhas && " Para passar uma ferramenta a um colega ou devolvê-la ao armazém, escolha o destino e carregue em Transferir."}
        </p>
        {lista.length === 0 && <div className="cartao text-sm text-muted">Não tem ferramentas atribuídas.</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          {lista.map((f) => (
            <div key={f.id} className="cartao space-y-3">
              <div>
                <div className="text-xs text-muted">N.º {f.n_inventario} · {f.categoria}</div>
                <Link href={`/ferramentas/${f.id}`} className="font-semibold hover:underline">
                  {f.marca} {f.nome}
                </Link>
                <div className="text-xs text-muted">Série {f.n_serie ?? "—"} · consigo desde {dataPt(f.atribuida_em)}</div>
              </div>
              {podeMoverMinhas && <FormMovimento ferramentaId={f.id} atualId={s.colaborador.id} colaboradores={outros} compacto />}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const pasta = await linkDoMenu("pasta_ferramentas");
  const emArmazem = lista.filter((f) => !f.colaborador).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Ferramentas</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/ler-qr" className="btn-sec">Ler QR code</Link>
          {pasta && <a href={pasta} target="_blank" rel="noopener noreferrer" className="btn-sec">Pasta no SharePoint</a>}
          <Link href="/etiquetas/ferramentas" className="btn-sec">Etiquetas QR</Link>
          {podeTodos(s, "equipamentos", "criar") && <Link href="/ferramentas/nova" className="btn">+ Nova ferramenta</Link>}
        </div>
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

      <p className="text-sm text-muted">
        {lista.length} ferramentas · {lista.length - emArmazem} com colaboradores · {emArmazem} em armazém
      </p>

      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead>
            <tr>
              <th>N.º</th><th>Ferramenta</th><th>Categoria</th><th>Série</th><th>Estado</th><th>Quem tem</th><th>Transferir</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((f) => (
              <tr key={f.id} className="hover:bg-brand-tint/40">
                <td className="font-mono text-xs">{f.n_inventario}</td>
                <td><Link href={`/ferramentas/${f.id}`} className="font-medium text-brand-ink hover:underline">{f.marca} {f.nome}</Link></td>
                <td className="text-xs">{f.categoria}</td>
                <td className="font-mono text-xs">{f.n_serie ?? "—"}</td>
                <td className="text-xs">{ESTADOS[f.estado] ?? f.estado}</td>
                <td>
                  {f.colaborador ? (
                    verColaborador
                      ? <Link href={`/colaboradores/${f.colaborador.id}`} className="hover:underline">{f.colaborador.nome}</Link>
                      : f.colaborador.nome
                  ) : (
                    <span className="text-muted/70">Armazém</span>
                  )}
                </td>
                <td className="min-w-56">
                  {(podeMoverTodas || (podeMoverMinhas && f.colaborador?.id === s.colaborador.id)) ? (
                    <FormMovimento ferramentaId={f.id} atualId={f.colaborador?.id ?? null} colaboradores={outros} compacto />
                  ) : <span className="text-xs text-muted/70">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
