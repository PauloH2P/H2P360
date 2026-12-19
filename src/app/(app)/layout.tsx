import Link from "next/link";
import { getSessao } from "@/lib/auth";
import { PERFIS, pode, podeTodos } from "@/lib/permissoes";
import { sair } from "./acoes";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const s = await getSessao();
  return (
    <div className="min-h-screen">
      <header className="bg-marca text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="text-lg font-bold">H2P360</Link>
          <nav className="flex flex-1 flex-wrap gap-4 text-sm">
            {pode(s, "equipamentos", "ver") && (
              <Link href="/ferramentas" className="hover:underline">
                {podeTodos(s, "equipamentos", "ver") ? "Ferramentas" : "As minhas ferramentas"}
              </Link>
            )}
            {pode(s, "frota", "ver") && (
              <Link href="/viaturas" className="hover:underline">
                {podeTodos(s, "frota", "ver") ? "Viaturas" : "A minha viatura"}
              </Link>
            )}
            {podeTodos(s, "utilizadores", "ver") && <Link href="/colaboradores" className="hover:underline">Colaboradores</Link>}
            {podeTodos(s, "utilizadores", "gerir") && <Link href="/utilizadores" className="hover:underline">Utilizadores</Link>}
            {podeTodos(s, "seguranca", "ver") && <Link href="/seguranca" className="hover:underline">Segurança</Link>}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/conta" className="opacity-90 hover:underline" title="A minha conta">
              {s.colaborador.nome}
              {s.colaborador.perfil !== "COLABORADOR" && (
                <span className="ml-2 rounded bg-white/20 px-1.5 py-0.5 text-xs">{PERFIS[s.colaborador.perfil]}</span>
              )}
            </Link>
            <form action={sair}>
              <button className="rounded border border-white/40 px-2 py-1 text-xs hover:bg-white/10">Sair</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4">{children}</main>
    </div>
  );
}
