"use client";

import { useRef, useState } from "react";
import { guardarPrecos, lerPropostaMapa, type ResultadoProposta } from "@/app/(app)/fluxo-acoes";
import type { Resultado } from "@/app/(app)/acoes";
import type { LinhaMapa, PropostaMapa as Proposta } from "@/lib/dados/mapas";
import { EXTENSOES_LEITURA } from "@/lib/documentos";
import { numeroCelula } from "@/lib/fluxo";
import { euro } from "@/lib/obras";
import { MAX_BYTES_QAS } from "@/lib/qas";
import { FormAcao } from "./FormAcao";

const dec = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));
const num = (v: number, c = 2) => v.toLocaleString("pt-PT", { minimumFractionDigits: c, maximumFractionDigits: 4 });
const campos = (p: Proposta | undefined, hoje: string) => ({ data: p?.data_rececao ?? hoje, valor: dec(p?.valor), link: p?.link ?? "", notas: p?.notas ?? "" });
const textos = (precos: Record<string, number>) => Object.fromEntries(Object.entries(precos).map(([k, v]) => [k, dec(v)]));

/** Escolhe-se o fornecedor, larga-se a proposta e os preços ficam preenchidos para rever. Só grava em "Guardar proposta". */
export function PropostaMapa({ mapaId, linhas, propostas, inicial, hoje, leituraAtiva, arquivar }: {
  mapaId: string; linhas: LinhaMapa[]; propostas: Proposta[]; inicial?: string; hoje: string; leituraAtiva: boolean; arquivar: boolean;
}) {
  const [id, setId] = useState(inicial ?? "");
  const atual = propostas.find((p) => p.id === id);
  const [f, setF] = useState(() => campos(atual, hoje));
  const [precos, setPrecos] = useState<Record<string, string>>(() => textos(atual?.precos ?? {}));
  const [lendo, setLendo] = useState(false);
  const [arrastar, setArrastar] = useState(false);
  const [erro, setErro] = useState("");
  const [lida, setLida] = useState<Extract<ResultadoProposta, { origem: string }> | null>(null);
  // Ficheiro largado: vai para a pasta da família no SharePoint ao guardar.
  const [ficheiro, setFicheiro] = useState<File | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  const mostrar = (p: Proposta | undefined) => { setId(p?.id ?? ""); setF(campos(p, hoje)); setPrecos(textos(p?.precos ?? {})); };
  const aplicar = (r: NonNullable<typeof lida>, p: Proposta) => {
    const n = Object.keys(r.precos).length;
    // Sem preços por linha, fica o valor global da proposta.
    setId(p.id); setPrecos(textos(r.precos));
    setF({ ...campos(p, hoje), valor: n ? "" : dec(r.total_sem_iva), notas: r.notas ?? p.notas ?? "" });
  };
  const escolher = (novo: string) => {
    const p = propostas.find((x) => x.id === novo);
    // Proposta lida antes de se saber de quem é: aplica-se ao fornecedor escolhido.
    if (p && lida && !id) aplicar(lida, p);
    else { if (id) setFicheiro(null); setLida(null); setErro(""); mostrar(p); }
  };
  async function ler(ficheiro: File) {
    setErro(""); setLida(null); setFicheiro(null);
    if (ficheiro.size > MAX_BYTES_QAS) { setErro("O ficheiro tem mais de 4 MB."); return; }
    if (arquivar) setFicheiro(ficheiro);
    setLendo(true);
    try {
      const fd = new FormData();
      fd.set("mapa_id", mapaId); fd.set("ficheiro", ficheiro);
      const r = await lerPropostaMapa(fd);
      if ("erro" in r) { setErro(r.erro); return; }
      if (!Object.keys(r.precos).length && r.total_sem_iva === null) { setErro("Não encontrei preços para as linhas deste mapa."); return; }
      setLida(r);
      const p = atual ?? propostas.find((x) => x.id === r.proposta_id);
      if (p) aplicar(r, p);
    } catch {
      setErro("Não foi possível ler o ficheiro. Tente outra vez.");
    } finally {
      setLendo(false);
    }
  }

  async function guardar(estado: Resultado, fd: FormData): Promise<Resultado> {
    if (ficheiro) fd.set("ficheiro", ficheiro);
    const { arquivado, ...r } = await guardarPrecos(estado, fd);
    if (arquivado) { setFicheiro(null); setF((x) => ({ ...x, link: arquivado })); }
    return r;
  }

  const soma = linhas.reduce((t, l) => t + Math.round(l.quantidade * (numeroCelula(precos[l.id]) ?? 0) * 100) / 100, 0);
  const n = lida ? Object.keys(lida.precos).length : 0;
  return (
    <section className="cartao space-y-3" id="precos">
      <h2 className="font-semibold">{atual ? `Proposta de ${atual.fornecedor}` : "Proposta de fornecedor"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="rotulo" htmlFor="proposta-fornecedor">Fornecedor</label>
          <select id="proposta-fornecedor" value={id} disabled={lendo} onChange={(e) => escolher(e.target.value)} className="campo">
            <option value="">Escolher…</option>
            {propostas.map((p) => <option key={p.id} value={p.id}>{p.fornecedor}{p.data_rececao ? " · recebida" : ""}</option>)}
          </select>
          <p className="mt-1 text-xs text-muted">Só aparecem fornecedores com pedido registado neste mapa.</p>
        </div>
        <div
          onDragOver={(e) => { e.preventDefault(); setArrastar(true); }} onDragLeave={() => setArrastar(false)}
          onDrop={(e) => { e.preventDefault(); setArrastar(false); const x = e.dataTransfer.files?.[0]; if (x && !lendo) ler(x); }}
          className={`rounded-md border-2 border-dashed p-3 text-center ${arrastar ? "border-brand bg-brand-tint" : "border-line"}`}
        >
          <p className="text-sm font-semibold">{lendo ? "A ler a proposta…" : "Largue aqui a proposta do fornecedor"}</p>
          <p className="text-xs text-muted">{leituraAtiva ? "PDF, fotografia ou Excel. Preenche os preços para rever; nada é gravado sem Guardar." : "Excel com Artigo ou Descrição, Quantidade e Preço. Para PDF e fotografias falta a chave da API do Claude em BACKOFFICE → Configurações."}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-sec" disabled={lendo} onClick={() => entrada.current?.click()}>{lendo ? "A ler…" : "Escolher ficheiro"}</button>
            <a href={`/mapas/${mapaId}/modelo`} download className="btn-sec">Descarregar modelo Excel</a>
          </div>
          <input ref={entrada} type="file" className="hidden" accept={EXTENSOES_LEITURA} aria-label="Proposta a ler" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) ler(x); }} />
        </div>
      </div>
      {erro && <p className="text-sm text-negative" role="alert">{erro}</p>}
      {ficheiro && !lendo && (
        <p className="text-sm">Ao guardar a proposta, «{ficheiro.name}» fica arquivado na pasta da família no SharePoint. <button type="button" className="text-muted underline" onClick={() => setFicheiro(null)}>Não arquivar</button></p>
      )}
      {lida && (
        <div className="space-y-1 rounded-md border border-warning bg-warning-tint p-3 text-sm" role="status">
          <p className="font-semibold">Preços encontrados para {n} de {linhas.length} linhas{lida.fornecedor_lido && ` · ${lida.fornecedor_lido}`}. Confirme antes de guardar.</p>
          {!atual && <p className="font-semibold text-negative">Escolha acima o fornecedor desta proposta.</p>}
          {atual && lida.proposta_id && lida.proposta_id !== atual.id && <p className="font-semibold text-negative">A proposta parece ser de outro fornecedor: {propostas.find((p) => p.id === lida.proposta_id)?.fornecedor}.</p>}
          {atual && n > 0 && lida.total_sem_iva !== null && Math.abs(lida.total_sem_iva - soma) > 0.05 && <p className="font-semibold text-negative">O total sem IVA da proposta ({euro(lida.total_sem_iva)}) não bate com a soma das linhas ({euro(soma)}).</p>}
          {lida.avisos.map((a, i) => <p key={i}>• {a}</p>)}
          {lida.extras.length > 0 && <p>Na proposta, sem linha no mapa: {lida.extras.slice(0, 15).join("; ")}{lida.extras.length > 15 && ` e mais ${lida.extras.length - 15}`}.</p>}
        </div>
      )}

      {atual && (
        <FormAcao key={atual.id} acao={guardar} botao="Guardar proposta" className="grid gap-3 sm:grid-cols-4">
          <input type="hidden" name="mapa_id" value={mapaId} /><input type="hidden" name="proposta_id" value={atual.id} />
          <div><label className="rotulo" htmlFor="data_rececao">Data de receção *</label><input id="data_rececao" name="data_rececao" type="date" required value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} className="campo" /></div>
          <div><label className="rotulo" htmlFor="valor">Valor global (€)</label><input id="valor" name="valor" inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} className="campo" /></div>
          <div><label className="rotulo" htmlFor="link">Link da proposta</label><input id="link" name="link" type="url" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} className="campo" /></div>
          <div><label className="rotulo" htmlFor="notas">Notas</label><input id="notas" name="notas" maxLength={2000} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} className="campo" /></div>
          <p className="col-span-full text-sm text-muted">Se o fornecedor só deu um preço global, preencha só o valor global.</p>
          <div className="col-span-full max-h-[60vh] overflow-auto rounded-md border border-line">
            <table className="tabela">
              <thead><tr><th>Artigo</th><th>Descrição</th><th className="text-right">Qt.</th><th className="text-right">Seco un.</th><th>Preço un. (€)</th></tr></thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.id} className={lida && lida.precos[l.id] === undefined ? "bg-warning-tint" : undefined}>
                    <td className="font-mono text-xs">{l.artigo ?? "—"}</td><td className="text-xs">{l.descricao}</td>
                    <td className="whitespace-nowrap text-right text-xs tabular-nums">{num(l.quantidade, 0)} {l.unidade}</td><td className="text-right text-xs tabular-nums">{num(l.seco_unit)}</td>
                    <td><input name={`p_${l.id}`} value={precos[l.id] ?? ""} onChange={(e) => setPrecos({ ...precos, [l.id]: e.target.value })} inputMode="decimal" aria-label={`Preço de ${l.descricao}`} className="campo w-28 text-right" /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="font-semibold"><td colSpan={4}>Soma das linhas</td><td className="text-right tabular-nums">{euro(soma)}</td></tr></tfoot>
            </table>
          </div>
        </FormAcao>
      )}
    </section>
  );
}
