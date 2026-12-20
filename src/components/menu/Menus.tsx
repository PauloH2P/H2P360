"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { areaAtiva, type AreaMenu } from "@/lib/menu";

export function MenuTopo({ menu }: { menu: AreaMenu[] }) {
  const ativa = areaAtiva(menu, usePathname());
  return (
    <nav className="order-last -mx-4 flex w-full gap-1 overflow-x-auto whitespace-nowrap px-4 md:order-none md:mx-0 md:w-auto md:flex-1 md:px-0" aria-label="Áreas">
      {menu.map((a) => (
        <Link
          key={a.id}
          href={a.href}
          aria-current={ativa?.id === a.id ? "page" : undefined}
          className={`rounded-md px-3 py-1.5 text-[13px] font-semibold tracking-wider ${ativa?.id === a.id ? "bg-ink text-white" : "hover:bg-ink/10"}`}
        >
          {a.rotulo}
        </Link>
      ))}
    </nav>
  );
}

export function MenuLateral({ menu }: { menu: AreaMenu[] }) {
  const caminho = usePathname();
  const ativa = areaAtiva(menu, caminho);
  if (!ativa || !ativa.itens.length) return null;
  return (
    <aside className="border-b border-line bg-surface-200 md:w-64 md:shrink-0 md:border-b-0 md:border-r print:hidden">
      <div className="hidden px-4 pb-2 pt-5 text-[11px] font-semibold uppercase tracking-wider text-muted md:block">{ativa.rotulo}</div>
      <nav className="flex gap-1 overflow-x-auto whitespace-nowrap px-4 py-2 md:flex-col md:px-2 md:py-0" aria-label={`Submenu ${ativa.rotulo}`}>
        {ativa.itens.map((i) => {
          if (!i.href) {
            return (
              <span key={i.rotulo} className="hidden items-center justify-between gap-2 rounded-md px-3 py-2 text-sm text-muted/70 md:flex" title="Ainda não disponível">
                {i.rotulo}<span className="text-[10px] uppercase tracking-wide">em breve</span>
              </span>
            );
          }
          const sel = caminho === i.href || caminho.startsWith(i.href + "/");
          return (
            <Link
              key={i.href}
              href={i.href}
              aria-current={sel ? "page" : undefined}
              className={`rounded-md px-3 py-2 text-sm ${sel ? "bg-brand-tint font-semibold text-ink md:border-l-4 md:border-brand md:pl-2" : "text-ink hover:bg-surface-100"}`}
            >
              {i.rotulo}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
