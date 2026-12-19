import Link from "next/link";
import { getSessao } from "@/lib/auth";
import { PERFIS, pode, podeTodos } from "@/lib/permissoes";
import { sair } from "./acoes";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const s = await getSessao();
  return (
    <div className="min-h-screen">
      <header className="border-b border-ink/10 bg-brand text-ink">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 md:flex-nowrap">
          <Link href="/" className="text-xl font-bold tracking-tight">H2P360</Link>
          <nav className="order-last -mx-4 flex w-full gap-5 overflow-x-auto whitespace-nowrap px-4 text-sm font-medium md:order-none md:mx-0 md:w-auto md:flex-1 md:px-0">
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
          <div className="ml-auto flex items-center gap-3 text-sm">
            <Link href="/conta" className="hover:underline" title="A minha conta">
              {s.colaborador.nome}
              {s.colaborador.perfil !== "COLABORADOR" && (
                <span className="ml-2 rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">{PERFIS[s.colaborador.perfil]}</span>
              )}
            </Link>
            <form action={sair}>
              <button className="rounded-md border border-ink/40 px-2 py-1 text-xs font-medium hover:bg-ink/10">Sair</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4">{children}</main>
    </div>
  );
}
