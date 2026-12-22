import Link from "next/link";
import { exigir } from "@/lib/auth";
import { CODIGOS_PERFIL, NOMES_MODULO, PERFIS, ePerfil, podeTodos, type Permissoes } from "@/lib/permissoes";
import { contarPorPerfil, lerMatriz } from "@/lib/dados/permissoes";
import { FormNiveis } from "@/components/FormNiveis";
import { FormPaginasPerfil } from "@/components/FormPaginasPerfil";
import { lerMenus } from "@/lib/dados/menus";
import { PAGINAS, podeVerPagina, type Pagina } from "@/lib/menu";

export default async function NiveisAcesso({ searchParams }: PageProps<"/niveis-acesso">) {
  await exigir("utilizadores", "gerir");
  const sp = await searchParams;
  const perfil = ePerfil(sp.perfil) ? sp.perfil : "PRODUCAO";
  const [matriz, contagem, menus] = await Promise.all([lerMatriz(), contarPorPerfil(), lerMenus()]);
  const valores: Record<string, "proprio" | "todos"> = {};
  for (const l of matriz) if (l.perfil_codigo === perfil && (l.ambito === "proprio" || l.ambito === "todos")) valores[`${l.modulo}.${l.acao}`] = l.ambito;
  const quem = { colaborador: { id: "" }, permissoes: valores as Permissoes };
  const area = new Map(menus.areas.map((a) => [a.codigo, a]));
  // Todas as páginas da plataforma, pela ordem do menu; as que não estão no menu ficam no fim.
  const paginas = (Object.keys(PAGINAS) as Pagina[]).map((p) => {
    const item = menus.itens.find((i) => i.pagina === p && i.visivel);
    const a = item && area.get(item.area_codigo);
    const { modulo, nome } = PAGINAS[p];
    const ambito = perfil === "ADMIN" ? "todos" : !podeVerPagina(quem, p) ? null : podeTodos(quem, modulo, "ver") ? "todos" : "proprio";
    return {
      pagina: p, itemId: item?.id ?? null, nome: item?.rotulo ?? nome, area: a?.titulo ?? "Fora do menu", modulo: NOMES_MODULO[modulo], ambito,
      visto: perfil === "ADMIN" || !item?.perfis || item.perfis.includes(perfil), ordem: item && a ? a.ordem * 1000 + item.ordem : 1e9,
    } as const;
  }).sort((x, y) => x.ordem - y.ordem);
  const pessoas = (p: string) => contagem.find((c) => c.perfil === p)?.n ?? 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Níveis de Acesso</h1>
        <p className="mt-1 text-sm text-muted">
          O que cada perfil pode fazer em cada módulo. <b>Próprio</b> = só o que é seu ou lhe está atribuído; <b>Todos</b> = todos os registos.
          O perfil de cada pessoa escolhe-se em Utilizadores. Para uma página abrir, o perfil precisa também da permissão «Ver» do módulo.
        </p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label="Perfis">
        {CODIGOS_PERFIL.map((p) => (
          <Link key={p} href={`/niveis-acesso?perfil=${p}`} aria-current={p === perfil ? "page" : undefined}
                className={`rounded-md border px-3 py-1.5 text-sm ${p === perfil ? "border-ink bg-ink font-semibold text-white" : "border-line bg-surface-200 hover:bg-surface-100"}`}>
            {PERFIS[p]} <span className="tabular-nums opacity-70">· {pessoas(p)}</span>
          </Link>
        ))}
      </nav>
      <section className="cartao space-y-3">
        <h2 className="font-semibold">Páginas ({paginas.length})</h2>
        <FormPaginasPerfil key={`p-${perfil}`} perfil={perfil} paginas={paginas} soLeitura={perfil === "ADMIN" || !menus.daBD} />
      </section>
      <section className="cartao space-y-3">
        <h2 className="font-semibold">Permissões por módulo</h2>
        {perfil === "ADMIN" && (
          <p className="text-sm text-muted">O ADMIN tem acesso a tudo e não se altera aqui, para nunca ficar sem quem gere a plataforma.</p>
        )}
        <FormNiveis key={perfil} perfil={perfil} valores={valores} soLeitura={perfil === "ADMIN"} />
      </section>
    </div>
  );
}
