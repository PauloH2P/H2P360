"use client";

import { useRef, useState } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import { guardarAutoHoras, lerHorasLancadas, lerMapaHoras, type HorasLidas } from "@/app/(app)/autos-acoes";
import { diasDoPeriodo, nomeDiaSemana, type FuncionarioAuto } from "@/lib/autos-horas";
import { eFimDeSemana } from "@/lib/distribuicao";
import { EXTENSOES_LEITURA } from "@/lib/documentos";
import { numeroCelula } from "@/lib/fluxo";
import { euro, horasPt } from "@/lib/obras";
import { MAX_BYTES_QAS } from "@/lib/qas";
import { FormAcao } from "./FormAcao";

type Opcao = { id: string; nome: string };
type Coluna = { k: number; nome: string; colaborador_id: string | null; valor: string; horas: Record<string, string> };
type Lido = Extract<HorasLidas, { funcionarios: unknown }>;
export type AutoInicial = {
  id: string; obra_id: string; empresa_id: string; inicio: string; fim: string; horas_original: number | null; valor_original: number | null; observacoes: string | null; funcionarios: FuncionarioAuto[];
};

const dec = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));
const cent = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
let chave = 0;
const coluna = (f: FuncionarioAuto): Coluna => ({ k: ++chave, nome: f.nome, colaborador_id: f.colaborador_id, valor: dec(f.valor_hora), horas: Object.fromEntries(Object.entries(f.horas).map(([d, h]) => [d, dec(h)])) });
/** Texto escrito numa célula → número; null se não se perceber. */
const ler = (t: string) => (t.trim() ? numeroCelula(t) : 0);

/** Grelha dias × funcionários de um auto. Preenche-se à mão, a partir do mapa do subempreiteiro ou das horas lançadas na app. */
export function AutoHoras({ obras, empresas, inicial, leituraAtiva, arquivar }: {
  obras: Opcao[]; empresas: Opcao[]; inicial?: AutoInicial; leituraAtiva: boolean; arquivar: boolean;
}) {
  const [c, setC] = useState({ obra_id: inicial?.obra_id ?? "", empresa_id: inicial?.empresa_id ?? "", inicio: inicial?.inicio ?? "", fim: inicial?.fim ?? "", observacoes: inicial?.observacoes ?? "" });
  const [cols, setCols] = useState<Coluna[]>(() => (inicial?.funcionarios ?? []).map(coluna));
  const [doc, setDoc] = useState({ horas: inicial?.horas_original ?? null, valor: inicial?.valor_original ?? null });
  const [avisos, setAvisos] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [arrastar, setArrastar] = useState(false);
  const [ficheiro, setFicheiro] = useState<File | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  const aplicar = (r: Lido) => {
    setCols(r.funcionarios.map(coluna)); setDoc({ horas: r.total_horas, valor: r.total_valor }); setAvisos(r.avisos);
    setC((x) => ({ ...x, inicio: r.inicio ?? x.inicio, fim: r.fim ?? x.fim }));
  };
  async function preencher(pedido: () => Promise<HorasLidas>) {
    setErro(""); setAvisos([]); setLendo(true);
    try {
      const r = await pedido();
      if ("erro" in r) setErro(r.erro); else aplicar(r);
    } catch {
      setErro("Não foi possível ler as horas. Tente outra vez.");
    } finally {
      setLendo(false);
    }
  }
  const campos = (...nomes: (keyof typeof c)[]) => { const fd = new FormData(); for (const n of nomes) fd.set(n, c[n]); return fd; };
  function largar(f: File) {
    if (!c.empresa_id) { setErro("Escolha primeiro o subempreiteiro."); return; }
    if (f.size > MAX_BYTES_QAS) { setErro("O ficheiro tem mais de 4 MB."); return; }
    setFicheiro(f);
    const fd = campos("empresa_id"); fd.set("ficheiro", f);
    preencher(() => lerMapaHoras(fd));
  }
  const mudar = (k: number, x: Partial<Coluna>) => setCols((l) => l.map((f) => (f.k === k ? { ...f, ...x } : f)));

  const dias = diasDoPeriodo(c.inicio, c.fim);
  const noPeriodo = new Set(dias);
  const fora = cols.reduce((n, f) => n + Object.entries(f.horas).filter(([d, h]) => ler(h) !== 0 && !noPeriodo.has(d)).length, 0);
  const horasDe = (f: Coluna) => cent(dias.reduce((t, d) => t + (ler(f.horas[d] ?? "") ?? 0), 0));
  const valorDe = (f: Coluna) => cent(dias.reduce((t, d) => t + cent((ler(f.horas[d] ?? "") ?? 0) * (ler(f.valor) ?? 0)), 0));
  const horas = cent(cols.reduce((t, f) => t + horasDe(f), 0)), valor = cent(cols.reduce((t, f) => t + valorDe(f), 0));

  async function guardar(estado: Resultado, fd: FormData): Promise<Resultado> {
    const maus = cols.flatMap((f) => [...(ler(f.valor) === null ? [`o valor/hora de ${f.nome}`] : []), ...dias.filter((d) => ler(f.horas[d] ?? "") === null).map((d) => `${f.nome}, dia ${Number(d.slice(8))}`)]);
    if (maus.length) return { erro: `Não percebo o número em: ${maus.slice(0, 3).join("; ")}.` };
    fd.set("dados", JSON.stringify({
      ...c, horas_original: doc.horas, valor_original: doc.valor,
      funcionarios: cols.map((f) => ({
        nome: f.nome, colaborador_id: f.colaborador_id, valor_hora: f.valor.trim() ? ler(f.valor) : null,
        horas: Object.fromEntries(Object.entries(f.horas).map(([d, h]) => [d, ler(h) ?? 0] as const).filter(([, h]) => h !== 0)),
      })),
    }));
    if (ficheiro && arquivar) fd.set("ficheiro", ficheiro);
    return guardarAutoHoras(estado, fd);
  }

  return (
    <div className="space-y-4">
      <section className="cartao grid gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2"><label className="rotulo" htmlFor="obra_id">Obra *</label>
          <select id="obra_id" className="campo" value={c.obra_id} onChange={(e) => setC({ ...c, obra_id: e.target.value })}><option value="">Escolher…</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="rotulo" htmlFor="empresa_id">Subempreiteiro *</label>
          <select id="empresa_id" className="campo" value={c.empresa_id} onChange={(e) => setC({ ...c, empresa_id: e.target.value })}><option value="">Escolher…</option>{empresas.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></div>
        <div><label className="rotulo" htmlFor="inicio">Início do período *</label><input id="inicio" type="date" className="campo" value={c.inicio} onChange={(e) => setC({ ...c, inicio: e.target.value })} /></div>
        <div><label className="rotulo" htmlFor="fim">Fim do período *</label><input id="fim" type="date" className="campo" value={c.fim} onChange={(e) => setC({ ...c, fim: e.target.value })} /></div>
        <div className="flex items-end sm:col-span-2"><button type="button" className="btn-sec" disabled={lendo} onClick={() => preencher(() => lerHorasLancadas(campos("obra_id", "empresa_id", "inicio", "fim")))}>Trazer as horas lançadas na app</button></div>
        <div
          onDragOver={(e) => { e.preventDefault(); setArrastar(true); }} onDragLeave={() => setArrastar(false)}
          onDrop={(e) => { e.preventDefault(); setArrastar(false); const x = e.dataTransfer.files?.[0]; if (x && !lendo) largar(x); }}
          className={`rounded-md border-2 border-dashed p-3 text-center sm:col-span-4 ${arrastar ? "border-brand bg-brand-tint" : "border-line"}`}
        >
          <p className="text-sm font-semibold">{lendo ? "A ler as horas…" : "Largue aqui o mapa de horas do subempreiteiro"}</p>
          <p className="text-xs text-muted">{leituraAtiva ? "PDF, fotografia ou Excel. Preenche a grelha para rever; nada é gravado sem Guardar." : "Falta a chave da API do Claude em BACKOFFICE → Configurações. Pode preencher a grelha à mão."}</p>
          <button type="button" className="btn-sec mt-2" disabled={lendo} onClick={() => entrada.current?.click()}>Escolher ficheiro</button>
          <input ref={entrada} type="file" className="hidden" accept={EXTENSOES_LEITURA} aria-label="Mapa de horas a ler" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) largar(x); }} />
          {ficheiro && arquivar && <p className="mt-2 text-xs">«{ficheiro.name}» fica arquivado na pasta da obra ao guardar. <button type="button" className="text-muted underline" onClick={() => setFicheiro(null)}>Não arquivar</button></p>}
        </div>
        {erro && <p className="text-sm text-negative sm:col-span-4" role="alert">{erro}</p>}
      </section>

      {avisos.length > 0 && (
        <div className="space-y-1 rounded-md border border-warning bg-warning-tint p-3 text-sm" role="status">
          <p className="font-semibold">Confirme antes de guardar:</p>{avisos.map((a, i) => <p key={i}>• {a}</p>)}
        </div>
      )}
      {doc.horas !== null && Math.abs(doc.horas - horas) > 0.005 && <p className="text-sm font-semibold text-negative">O mapa do subempreiteiro diz {horasPt(doc.horas)} horas e a grelha tem {horasPt(horas)}.</p>}
      {doc.valor !== null && Math.abs(doc.valor - valor) > 0.05 && <p className="text-sm font-semibold text-negative">O mapa do subempreiteiro diz {euro(doc.valor)} e a grelha dá {euro(valor)}.</p>}
      {fora > 0 && <p className="text-sm font-semibold text-negative">Há {fora} {fora === 1 ? "dia com horas" : "dias com horas"} fora do período escolhido. Corrija as datas.</p>}

      <section className="cartao space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Horas por funcionário</h2>
          <button type="button" className="btn-sec" onClick={() => setCols([...cols, coluna({ nome: "", colaborador_id: null, valor_hora: null, horas: {} })])}>+ Funcionário</button>
        </div>
        {!dias.length && <p className="text-sm text-muted">Escolha o período (até 63 dias) para ver a grelha.</p>}
        {dias.length > 0 && cols.length > 0 && (
          <div className="max-h-[70vh] overflow-auto rounded-md border border-line">
            <table className="tabela">
              <thead className="sticky top-0 z-10">
                <tr><th>Dia</th>{cols.map((f) => (
                  <th key={f.k} className="min-w-36 font-normal normal-case">
                    <input value={f.nome} onChange={(e) => mudar(f.k, { nome: e.target.value, colaborador_id: null })} placeholder="Nome" aria-label="Nome do funcionário" maxLength={120} className="campo text-ink" />
                    <div className="mt-1 flex items-center gap-1"><input value={f.valor} onChange={(e) => mudar(f.k, { valor: e.target.value })} inputMode="decimal" placeholder="€/hora" aria-label={`Valor por hora de ${f.nome}`} className={`campo text-right text-ink ${!f.valor.trim() ? "border-negative" : ""}`} />
                      <button type="button" className="px-1 text-white" aria-label={`Retirar ${f.nome}`} onClick={() => setCols(cols.filter((x) => x.k !== f.k))}>✕</button></div>
                  </th>))}
                </tr>
              </thead>
              <tbody>
                {dias.map((d) => (
                  <tr key={d} className={eFimDeSemana(d) ? "bg-brand-tint/40" : undefined}>
                    <td className="whitespace-nowrap text-xs"><span className="font-semibold tabular-nums">{d.slice(8)}/{d.slice(5, 7)}</span> <span className="text-muted">{nomeDiaSemana(d).slice(0, 3)}</span></td>
                    {cols.map((f) => <td key={f.k}><input value={f.horas[d] ?? ""} onChange={(e) => mudar(f.k, { horas: { ...f.horas, [d]: e.target.value } })} inputMode="decimal" aria-label={`${f.nome}, ${d}`} className="campo w-24 text-right" /></td>)}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="font-semibold"><td>Total</td>{cols.map((f) => <td key={f.k} className="text-right tabular-nums">{horasPt(horasDe(f))} h<div className="text-xs font-normal">{euro(valorDe(f))}</div></td>)}</tr></tfoot>
            </table>
          </div>
        )}
        <p className="text-right text-lg font-bold tabular-nums">{horasPt(horas)} h · {euro(valor)}</p>
        <FormAcao acao={guardar} botao={inicial ? "Guardar alterações" : "Guardar auto"} className="space-y-3">
          {inicial && <input type="hidden" name="id" value={inicial.id} />}
          <div><label className="rotulo" htmlFor="observacoes">Observações</label><textarea id="observacoes" rows={2} maxLength={2000} className="campo" value={c.observacoes} onChange={(e) => setC({ ...c, observacoes: e.target.value })} /></div>
        </FormAcao>
      </section>
    </div>
  );
}
