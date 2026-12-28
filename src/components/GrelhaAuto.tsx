"use client";

import { memo, useActionState, useCallback, useMemo, useState } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import { guardarQuantidades } from "@/app/(app)/financeiro-acoes";
import { euro, qtd } from "@/lib/compras";
import { comTitulos, lerQuantidade, totaisAuto, type LinhaAuto } from "@/lib/financeiro";
import { semReiniciar } from "@/lib/formulario";

const escrever = (n: number) => (n ? String(n).replace(".", ",") : "");
const junto = (n: number) => Number(n.toFixed(6));

const Linha = memo(function Linha({ l, texto, editar, mudar }: { l: LinhaAuto; texto: string; editar: boolean; mudar: (id: string, t: string) => void }) {
  if (l.quantidade === null) return <tr className="bg-surface-100 font-semibold"><td className="font-mono text-xs">{l.artigo}</td><td colSpan={9}>{l.descricao}</td></tr>;
  const atual = lerQuantidade(texto), acumulado = junto(l.anterior + (atual ?? 0)), saldo = junto(l.quantidade - acumulado);
  return (
    <tr className="align-top">
      <td className="font-mono text-xs">{l.artigo}</td><td className="min-w-52 whitespace-pre-line">{l.descricao}</td><td>{l.unidade}</td>
      <td className="text-right tabular-nums">{qtd(l.quantidade)}</td><td className="whitespace-nowrap text-right tabular-nums">{euro(l.preco_unit ?? 0)}</td><td className="text-right tabular-nums">{qtd(l.anterior)}</td>
      <td className="text-right">
        {editar ? (
          <span className="flex items-center justify-end gap-1">
            <button type="button" className="text-xs text-brand-ink hover:underline" title="Medir tudo o que falta" onClick={() => mudar(l.id, escrever(junto(l.quantidade! - l.anterior)))}>Tudo</button>
            <input value={texto} onChange={(e) => mudar(l.id, e.target.value)} inputMode="decimal" aria-label={`Quantidade deste auto: ${l.descricao.slice(0, 80)}`} aria-invalid={atual === null}
              className={`campo w-20 px-2 py-1 text-right ${atual === null ? "border-negative" : ""}`} />
          </span>
        ) : <span className="tabular-nums">{qtd(l.atual)}</span>}
      </td>
      <td className="text-right tabular-nums">{qtd(acumulado)}</td>
      <td className={`text-right tabular-nums ${saldo < 0 ? "font-semibold text-negative" : ""}`}>{qtd(saldo)}{saldo < 0 && <span className="block text-xs">acima do contrato</span>}</td>
      <td className="whitespace-nowrap text-right tabular-nums">{euro((atual ?? 0) * (l.preco_unit ?? 0))}</td>
    </tr>
  );
});

/** Quantidades do mês por artigo, com o acumulado e o saldo a mudar enquanto se escreve. */
export function GrelhaAuto({ id, linhas, editar }: { id: string; linhas: LinhaAuto[]; editar: boolean }) {
  const [textos, setTextos] = useState<Record<string, string>>(() => Object.fromEntries(linhas.map((l) => [l.id, escrever(l.atual)])));
  const [porGuardar, setPorGuardar] = useState(false);
  const [q, setQ] = useState("");
  const [so, setSo] = useState("");
  const mudar = useCallback((l: string, t: string) => { setTextos((x) => ({ ...x, [l]: t })); setPorGuardar(true); }, []);
  const [estado, exec, pendente] = useActionState<Resultado, FormData>(async (a, fd) => {
    const r = await guardarQuantidades(a, fd);
    if (r?.ok) setPorGuardar(false);
    return r;
  }, {});
  const medidas = useMemo(() => linhas.map((l) => ({ l, m: { ...l, atual: lerQuantidade(textos[l.id] ?? "") ?? 0 } })), [linhas, textos]);
  const t = useMemo(() => totaisAuto(medidas.map((x) => x.m)), [medidas]);
  const originais = useMemo(() => new Map(linhas.map((l) => [l.id, l])), [linhas]);
  const invalidas = Object.values(textos).filter((v) => lerQuantidade(v) === null).length;
  const procura = q.trim().toLowerCase();
  const visiveis = useMemo(() => (!procura && !so ? linhas : comTitulos(medidas.map((x) => x.m), (l) =>
    (!procura || `${l.artigo ?? ""} ${l.descricao}`.toLowerCase().includes(procura))
    && (!so || (l.quantidade !== null && (so === "auto" ? l.atual !== 0 : so === "saldo" ? junto(l.quantidade - l.anterior - l.atual) > 0 : junto(l.quantidade - l.anterior - l.atual) < 0))))), [linhas, medidas, procura, so]);
  return (
    <form onSubmit={semReiniciar(exec)} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="quantidades" value={JSON.stringify(Object.fromEntries(medidas.filter((x) => x.m.atual).map((x) => [x.l.id, x.m.atual])))} />
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {([["Contrato", t.contrato], ["Autos anteriores", t.anterior], ["Este auto", t.atual], ["Acumulado", t.acumulado], ["Falta faturar", t.saldo]] as const).map(([r, v]) => (
          <div key={r} className="cartao"><dt className="text-xs text-muted">{r}</dt><dd className="text-xl font-bold tabular-nums">{euro(v)}</dd></div>
        ))}
      </dl>
      <div className="cartao flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder="Procurar artigo…" aria-label="Procurar artigo" className="campo max-w-xs" />
        <select value={so} onChange={(e) => setSo(e.target.value)} aria-label="Mostrar" className="campo w-auto">
          <option value="">Todos os artigos</option><option value="auto">Medidos neste auto</option><option value="saldo">Com saldo por medir</option><option value="acima">Acima do contrato</option>
        </select>
        {editar && <button className="btn" disabled={pendente || invalidas > 0}>{pendente ? "A guardar…" : "Guardar quantidades"}</button>}
        {invalidas > 0 ? <p className="text-sm text-negative" role="alert">Há {invalidas} quantidade(s) que não são números.</p>
          : estado?.erro ? <p className="text-sm text-negative" role="alert">{estado.erro}</p>
          : porGuardar ? <p className="text-sm text-warning">Alterações por guardar.</p>
          : estado?.ok && <p className="text-sm text-positive" role="status">{estado.ok}</p>}
      </div>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela text-sm [&_td]:px-2 [&_th]:px-2">
          <thead><tr><th>Pos.</th><th>Designação</th><th>Un.</th><th className="text-right">Contrato</th><th className="text-right">Preço unit.</th><th className="text-right">Anterior</th><th className="text-right">Este auto</th><th className="text-right">Acumulado</th><th className="text-right">Saldo</th><th className="text-right">Valor do auto</th></tr></thead>
          <tbody>
            {visiveis.map((l) => <Linha key={l.id} l={originais.get(l.id)!} texto={textos[l.id] ?? ""} editar={editar} mudar={mudar} />)}
            {!visiveis.length && <tr><td colSpan={10} className="text-sm text-muted">Nenhum artigo com este filtro.</td></tr>}
          </tbody>
        </table>
      </div>
    </form>
  );
}
