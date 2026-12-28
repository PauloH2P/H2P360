import Link from "next/link";
import type { ReactNode } from "react";
import { euro } from "@/lib/compras";
import { opcoesObra } from "./Campos";

type Parametros = Record<string, string | number | null | undefined>;
/** Endereço com os parâmetros que tiverem valor. */
export const ligacao = (base: string, p: Parametros) => {
  const q = new URLSearchParams(Object.entries(p).flatMap(([k, v]) => (v === null || v === undefined || v === "" ? [] : [[k, String(v)]])));
  return q.size ? `${base}?${q}` : base;
};

export const MESES = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2000, i, 15)).toLocaleDateString("pt-PT", { month: "long", timeZone: "UTC" }));
export const mesCurto = (m: number) => MESES[m - 1].slice(0, 3);

export const Separadores = ({ opcoes, atual, rotulo }: { opcoes: { v: string; r: string; href: string }[]; atual: string; rotulo: string }) => (
  <nav aria-label={rotulo} className="flex flex-wrap gap-2 text-sm">
    {opcoes.map((o) => (
      <Link key={o.v} href={o.href} aria-current={o.v === atual ? "page" : undefined}
        className={`rounded-full px-3 py-1 ${o.v === atual ? "bg-brand font-semibold text-ink" : "border border-line-strong bg-surface-200"}`}>{o.r}</Link>
    ))}
  </nav>
);

/** ano "todos" → sem ano. Sem ano na ligação, o ano corrente. O mês só conta com ano. */
export function lerPeriodo(sp: Record<string, string | string[] | undefined>, hoje: string): { ano: number | null; mes: number | null } {
  const ano = sp.ano === "todos" ? null : typeof sp.ano === "string" && /^20\d{2}$/.test(sp.ano) ? Number(sp.ano) : Number(hoje.slice(0, 4));
  const mes = ano && typeof sp.mes === "string" && /^([1-9]|1[0-2])$/.test(sp.mes) ? Number(sp.mes) : null;
  return { ano, mes };
}
export const nomePeriodo = (p: { ano: number | null; mes: number | null }) => (p.ano ? (p.mes ? `${MESES[p.mes - 1]} de ${p.ano}` : String(p.ano)) : "todos os anos");

export function FiltroPeriodo({ ocultos, periodo, comMes, comTodos = true, obras, obra, hoje, children }: {
  ocultos?: Parametros; periodo: { ano: number | null; mes: number | null }; comMes?: boolean; comTodos?: boolean;
  obras: { id: string; codigo: string; nome: string }[]; obra?: string; hoje: string; children?: ReactNode;
}) {
  const este = Number(hoje.slice(0, 4));
  const anos = Array.from({ length: este - 2022 + 1 }, (_, i) => este + 1 - i);
  if (periodo.ano && !anos.includes(periodo.ano)) anos.push(periodo.ano);
  return (
    <form className="cartao flex flex-wrap gap-3">
      {Object.entries(ocultos ?? {}).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <select name="ano" defaultValue={periodo.ano ?? "todos"} className="campo w-auto" aria-label="Ano">
        {comTodos && <option value="todos">Todos os anos</option>}
        {anos.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
      {comMes && (
        <select name="mes" defaultValue={periodo.mes ?? ""} className="campo w-auto" aria-label="Mês">
          <option value="">Todos os meses</option>
          {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      )}
      <select name="obra" defaultValue={obra ?? ""} className="campo max-w-sm" aria-label="Obra">
        <option value="">Todas as obras</option>
        {opcoesObra(obras).map((o) => <option key={o.v} value={o.v}>{o.r}</option>)}
      </select>
      {children}
      <button className="btn">Filtrar</button>
    </form>
  );
}

export const Cartoes = ({ itens }: { itens: { t: string; v: string; nota?: string }[] }) => (
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {itens.map((i) => (
      <div key={i.t} className="cartao"><div className="text-xs text-muted">{i.t}</div><div className="text-xl font-bold tabular-nums">{i.v}</div>{i.nota && <div className="text-xs text-muted">{i.nota}</div>}</div>
    ))}
  </div>
);

/** Zero aparece como travessão, para a grelha se ler depressa. */
export const Valor = ({ v, casas = 2, forte }: { v: number; casas?: number; forte?: boolean }) => (
  <td className={`whitespace-nowrap text-right tabular-nums ${forte ? "font-semibold" : ""} ${v < 0 ? "text-negative" : ""}`}>{Math.abs(v) < 0.005 ? <span className="text-muted">—</span> : euro(v, casas)}</td>
);

export type LinhaGrelha = { chave: string; obra: ReactNode; extra?: ReactNode[]; valores: Record<string, number> };
/** Uma linha por obra e uma coluna por mês ou ano, com totais, como no ficheiro CARTEIRA. A primeira coluna fica fixa ao deslizar. */
export function Grelha({ linhas, colunas, extras = [], vazio }: { linhas: LinhaGrelha[]; colunas: { k: string; r: string }[]; extras?: string[]; vazio: string }) {
  const soma = (l: LinhaGrelha) => colunas.reduce((t, c) => t + (l.valores[c.k] ?? 0), 0);
  return (
    <div className="cartao overflow-x-auto p-0">
      <table className="tabela text-xs [&_td]:px-2 [&_th]:px-2">
        <thead><tr><th className="sticky left-0 z-10">Obra</th>{extras.map((e) => <th key={e}>{e}</th>)}{colunas.map((c) => <th key={c.k} className="text-right">{c.r}</th>)}<th className="text-right">Total</th></tr></thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave}>
              <td className="sticky left-0 bg-surface-200">{l.obra}</td>{l.extra?.map((e, i) => <td key={i} className="whitespace-nowrap text-xs">{e}</td>)}
              {colunas.map((c) => <Valor key={c.k} v={l.valores[c.k] ?? 0} casas={0} />)}<Valor v={soma(l)} casas={0} forte />
            </tr>
          ))}
          {!linhas.length && <tr><td colSpan={colunas.length + extras.length + 2} className="text-sm text-muted">{vazio}</td></tr>}
        </tbody>
        {linhas.length > 0 && (
          <tfoot><tr className="font-semibold"><td className="sticky left-0 bg-surface-200">Total ({linhas.length})</td>{extras.map((e) => <td key={e} />)}
            {colunas.map((c) => <Valor key={c.k} v={linhas.reduce((t, l) => t + (l.valores[c.k] ?? 0), 0)} casas={0} />)}<Valor v={linhas.reduce((t, l) => t + soma(l), 0)} casas={0} forte /></tr></tfoot>
        )}
      </table>
    </div>
  );
}

export const NomeObra = ({ id, codigo, nome }: { id: string | null; codigo: string | null; nome: string | null }) =>
  id ? <Link href={`/obras/${id}`} className="text-brand-ink hover:underline"><span className="font-mono">{codigo}</span><span className="block max-w-44 truncate text-xs text-muted">{nome}</span></Link>
    : <span className="font-medium text-warning">Sem obra</span>;
