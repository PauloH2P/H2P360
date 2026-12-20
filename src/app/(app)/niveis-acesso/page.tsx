import Link from "next/link";
import { exigir } from "@/lib/auth";
import { CODIGOS_PERFIL, PERFIS, ePerfil } from "@/lib/permissoes";
import { contarPorPerfil, lerMatriz } from "@/lib/dados/permissoes";
import { FormNiveis } from "@/components/FormNiveis";

export default async function NiveisAcesso({ searchParams }: PageProps<"/niveis-acesso">) {
  await exigir("utilizadores", "gerir");
  const sp = await searchParams;
  const perfil = ePerfil(sp.perfil) ? sp.perfil : "PRODUCAO";
  const [matriz, contagem] = await Promise.all([lerMatriz(), contarPorPerfil()]);
  const valores: Record<string, "proprio" | "todos"> = {};
  for (const l of matriz) if (l.perfil_codigo === perfil && (l.ambito === "proprio" || l.ambito === "todos")) valores[`${l.modulo}.${l.acao}`] = l.ambito;
  const pessoas = (p: string) => contagem.find((c) => c.perfil === p)?.n ?? 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Níveis de acesso</h1>
        <p className="mt-1 text-sm text-muted">
          O que cada perfil pode fazer em cada módulo. <b>Próprio</b> = só o que é seu ou lhe está atribuído; <b>Todos</b> = todos os registos.
          O perfil de cada pessoa escolhe-se em Utilizadores. Quem vê cada submenu escolhe-se em Menus.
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
        {perfil === "ADMIN" && (
          <p className="text-sm text-muted">O ADMIN tem acesso a tudo e não se altera aqui, para nunca ficar sem quem gere a plataforma.</p>
        )}
        <FormNiveis key={perfil} perfil={perfil} valores={valores} soLeitura={perfil === "ADMIN"} />
      </section>
    </div>
  );
}
