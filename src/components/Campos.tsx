import type { ReactNode } from "react";

/** Campos simples de formulário (sem estado): servem páginas do servidor e do cliente. */
export function Campo({ nome, rotulo, valor, largo, id = nome, ...p }: {
  nome: string; rotulo: string; valor?: string | number | null; largo?: boolean; id?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "defaultValue">) {
  const v = typeof valor === "number" ? String(valor).replace(".", ",") : valor ?? "";
  return (
    <div className={largo ? "sm:col-span-2" : undefined}>
      <label className="rotulo" htmlFor={id}>{rotulo}</label>
      <input id={id} name={nome} defaultValue={v} className="campo" {...p} />
    </div>
  );
}

export function Escolha({ nome, rotulo, valor, vazio, opcoes, largo, id = nome, ...p }: {
  nome: string; rotulo: string; valor?: string | null; vazio?: string; opcoes: { v: string; r: string }[]; largo?: boolean; id?: string;
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "name" | "defaultValue">) {
  return (
    <div className={largo ? "sm:col-span-2" : undefined}>
      <label className="rotulo" htmlFor={id}>{rotulo}</label>
      <select id={id} name={nome} defaultValue={valor ?? ""} className="campo" {...p}>
        {vazio !== undefined && <option value="">{vazio}</option>}
        {opcoes.map((o) => <option key={o.v} value={o.v}>{o.r}</option>)}
      </select>
    </div>
  );
}

export const opcoesDe = (o: Record<string, string>) => Object.entries(o).map(([v, r]) => ({ v, r }));
export const opcoesObra = (l: { id: string; codigo: string; nome: string }[]) => l.map((o) => ({ v: o.id, r: `${o.codigo} · ${o.nome}` }));
export const opcoesNome = (l: { id: string; nome: string }[]) => l.map((o) => ({ v: o.id, r: o.nome }));

export function Cabecalho({ titulo, voltar, children }: { titulo: ReactNode; voltar?: ReactNode; children?: ReactNode }) {
  return (
    <>
      {voltar}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{titulo}</h1>
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    </>
  );
}

const COR = { ok: "bg-positive-tint text-positive", aviso: "bg-warning-tint text-warning", mau: "bg-negative-tint text-negative", neutro: "bg-surface-100 text-muted" } as const;
export function Pilula({ cor, children }: { cor: keyof typeof COR; children: ReactNode }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${COR[cor]}`}>{children}</span>;
}

export const lerTexto = (v: unknown, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const lerId = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);
export const hojePt = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
