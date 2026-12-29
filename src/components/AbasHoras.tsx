import Link from "next/link";

const ABAS = [
  { id: "mes", href: "/horas", rotulo: "Mês" },
  { id: "calendario", href: "/horas/calendario", rotulo: "Calendário do trabalhador" },
  { id: "obra", href: "/horas/obra", rotulo: "Folha diária da obra" },
] as const;

/** Separadores do Registo de horas. `q` = parâmetros a manter (ex.: mes=2026-12). */
export function AbasHoras({ atual, q = "" }: { atual: (typeof ABAS)[number]["id"]; q?: string }) {
  return (
    <nav className="flex flex-wrap gap-2 text-sm" aria-label="Vistas do registo de horas">
      {ABAS.map((a) => (
        <Link key={a.id} href={q ? `${a.href}?${q}` : a.href} aria-current={a.id === atual ? "page" : undefined}
              className={`rounded-full px-3 py-1 ${a.id === atual ? "bg-brand text-ink font-semibold" : "bg-surface-200 border border-line-strong"}`}>
          {a.rotulo}
        </Link>
      ))}
    </nav>
  );
}
