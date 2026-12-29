import Link from "next/link";
import { exigir } from "@/lib/auth";
import { ACOES, ACOES_DOC, CODIGOS_PERFIL, PERFIS, ePerfil, montarPermissoes, type Acao, type Ambito } from "@/lib/permissoes";
import { contarPorPerfil, lerPermissoes, lerPermissoesDocs } from "@/lib/dados/permissoes";
import { listarTipos } from "@/lib/dados/docs";
import { FormPaginasPerfil } from "@/components/FormPaginasPerfil";
import { lerMenus } from "@/lib/dados/menus";
import { PAGINAS, defPagina, type Pagina } from "@/lib/menu";

const TUDO = Object.fromEntries(ACOES.map((a) => [a, "todos"])) as Record<Acao, Ambito>;

export default async function NiveisAcesso({ searchParams }: PageProps<"/niveis-acesso">) {
  await exigir("niveis", "gerir");
  const sp = await searchParams;
  const perfil = ePerfil(sp.perfil) ? sp.perfil : "PRODUCAO";
  const admin = perfil === "ADMIN";
  const [linhas, linhasDocs, tiposDoc, contagem, menus] = await Promise.all([lerPermissoes(perfil), lerPermissoesDocs(perfil), listarTipos(true), contarPorPerfil(), lerMenus()]);
  const permissoes = montarPermissoes(linhas);
  const area = new Map(menus.areas.map((a) => [a.codigo, a]));
  // Todas as páginas da plataforma, pela ordem do menu; as que não estão no menu ficam no fim. Requisições é um atalho de Documentos.
  const paginas = (Object.keys(PAGINAS) as Pagina[]).filter((p) => p !== "requisicoes").map((p) => {
    const item = menus.itens.find((i) => i.pagina === p && i.visivel);
    const a = item && area.get(item.area_codigo);
    const { modulo, nome, acoes, proprio = [] } = defPagina(p);
    return {
      pagina: p, itemId: item?.id ?? null, nome: item?.rotulo ?? nome, area: a?.titulo ?? "Fora do menu", modulo, acoes, proprio,
      valores: admin ? TUDO : modulo ? Object.fromEntries(acoes.map((x) => [x, permissoes[`${modulo}.${x}`] ?? null])) : {},
      visto: admin || !item?.perfis || item.perfis.includes(perfil), ordem: item && a ? a.ordem * 1000 + item.ordem : 1e9,
    };
  }).sort((x, y) => x.ordem - y.ordem);
  const tipos = tiposDoc.map((t) => {
    const d = linhasDocs.find((x) => x.conf_documento_id === t.id);
    return { id: t.id, codigo: t.codigo, nome: t.nome, ativo: admin || !!d?.ativo, valores: admin ? TUDO : Object.fromEntries(ACOES_DOC.map((x) => [x, d?.[x] ?? null])) };
  });
  const pessoas = (p: string) => contagem.find((c) => c.perfil === p)?.n ?? 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Níveis de Acesso</h1>
        <p className="mt-1 text-sm text-muted">
          O que cada perfil pode fazer em cada página. <b>Próprio</b> = só o que é seu ou lhe está atribuído; <b>Todos</b> = todos os registos.
          Uma página só abre com «Ver» (ou «Gerir», nas páginas de configuração). O perfil de cada pessoa escolhe-se em Utilizadores.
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
        {admin && <p className="text-sm text-muted">O ADMIN tem acesso a tudo e não se altera aqui, para nunca ficar sem quem gere a plataforma.</p>}
        <FormPaginasPerfil key={perfil} perfil={perfil} paginas={paginas} tipos={tipos} soLeitura={admin || !menus.daBD} />
      </section>
    </div>
  );
}
