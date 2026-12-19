import Link from "next/link";
import { getSessao } from "@/lib/auth";
import { PERFIS } from "@/lib/permissoes";
import { menuPara } from "@/lib/menu";
import { MenuLateral, MenuTopo } from "@/components/menu/Menus";
import { sair } from "./acoes";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const s = await getSessao();
  const menu = menuPara(s);
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-ink/10 bg-brand text-ink">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 md:flex-nowrap">
          <Link href="/" className="text-xl font-bold tracking-tight">H2P360</Link>
          <MenuTopo menu={menu} />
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
      <div className="flex flex-1 flex-col md:flex-row">
        <MenuLateral menu={menu} />
        <main className="min-w-0 flex-1 p-4 md:p-6"><div className="mx-auto max-w-6xl">{children}</div></main>
      </div>
    </div>
  );
}
