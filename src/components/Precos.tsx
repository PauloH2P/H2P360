"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import { apagarPreco, guardarPreco, importarArtigos, type ResultadoLista } from "@/app/(app)/compras-acoes";
import { Pesquisa } from "@/components/NovoDocumento";
import { precoLiquido } from "@/lib/artigos-excel";
import { euro, pct } from "@/lib/compras";
import { semReiniciar } from "@/lib/formulario";
import { dataPt } from "@/lib/tipos";

// Preços dos artigos por fornecedor: a mesma tabela serve a ficha do artigo (uma linha por fornecedor) e a do fornecedor (uma linha por artigo).

type Linha = {
  id: string; codigo?: string; nome: string; href: string; familia: string | null; unidade: string; inativo: boolean;
  referencia_fornecedor: string | null; preco: number; desconto_pct: number; data: string;
};
const dec = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));

export function TabelaPrecos({ fixo, linhas, opcoes, familias, editar, vazio }: {
  fixo: { artigo_id: string } | { fornecedor_id: string }; linhas: Linha[]; opcoes: { id: string; rotulo: string }[];
  familias?: { codigo: string; nome: string }[]; editar: boolean; vazio: string;
}) {
  const porArtigo = "fornecedor_id" in fixo;
  const [aEditar, setAEditar] = useState<Linha | null>(null);
  const [versao, setVersao] = useState(0);
  const [q, setQ] = useState("");
  const [familia, setFamilia] = useState("");
  const t = q.trim().toLowerCase();
  const vistas = linhas.filter((l) => (!familia || l.familia === familia) && (!t || [l.codigo, l.nome, l.referencia_fornecedor].some((x) => x?.toLowerCase().includes(t))));
  const usadas = new Set(linhas.map((l) => l.familia));
  return (
    <div className="space-y-3">
      {editar && <FormPreco key={`${aEditar?.id ?? "novo"}-${versao}`} fixo={fixo} l={aEditar} opcoes={opcoes} cancelar={() => setAEditar(null)} guardado={() => { setAEditar(null); setVersao((v) => v + 1); }} />}
      {porArtigo && linhas.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar por referência ou designação" aria-label="Procurar" className="campo max-w-md" />
          <select value={familia} onChange={(e) => setFamilia(e.target.value)} aria-label="Família" className="campo w-56">
            <option value="">Todas as famílias</option>
            {familias?.filter((f) => usadas.has(f.codigo)).map((f) => <option key={f.codigo} value={f.codigo}>{f.codigo} · {f.nome}</option>)}
          </select>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="tabela">
          <thead><tr>{porArtigo ? <><th>Referência H2P</th><th>Designação</th><th>Família</th></> : <th>Fornecedor</th>}<th>Ref. do fornecedor</th><th>Un.</th>
            <th className="text-right">Preço</th><th className="text-right">Desc.</th><th className="text-right">Líquido</th><th>Atualizado</th>{editar && <th />}</tr></thead>
          <tbody>
            {vistas.map((l) => (
              <tr key={l.id} className={l.inativo ? "text-muted" : undefined}>
                {porArtigo && <td className="whitespace-nowrap"><Link href={l.href} className="font-mono font-semibold text-brand-ink hover:underline">{l.codigo}</Link></td>}
                <td className="min-w-48">{porArtigo ? l.nome : <Link href={l.href} className="font-semibold text-brand-ink hover:underline">{l.nome}</Link>}{l.inativo && " (inativo)"}</td>
                {porArtigo && <td className="font-mono text-xs">{l.familia ?? "—"}</td>}
                <td className="font-mono text-xs">{l.referencia_fornecedor ?? "—"}</td>
                <td className="text-xs">{l.unidade}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{precoEuro(l.preco)}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{l.desconto_pct ? pct(l.desconto_pct) : "—"}</td>
                <td className="whitespace-nowrap text-right font-semibold tabular-nums">{precoEuro(precoLiquido(l))}</td>
                <td className="whitespace-nowrap text-xs">{dataPt(l.data)}</td>
                {editar && <td className="whitespace-nowrap"><button type="button" className="mr-3 text-sm text-brand-ink hover:underline" onClick={() => setAEditar(l)} aria-label={`Editar ${l.codigo ?? l.nome}`}>Editar</button>
                  <Remover campos={{ ...fixo, [porArtigo ? "artigo_id" : "fornecedor_id"]: l.id }} nome={l.codigo ?? l.nome} /></td>}
              </tr>
            ))}
            {!vistas.length && <tr><td colSpan={porArtigo ? 10 : 8} className="text-center text-sm text-muted">{linhas.length ? "Nada encontrado." : vazio}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Preços de cabos e afins têm mais de 2 casas decimais. */
const precoEuro = (v: number) => euro(v, Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 4 : 2);

function FormPreco({ fixo, l, opcoes, cancelar, guardado }: {
  fixo: { artigo_id: string } | { fornecedor_id: string }; l: Linha | null; opcoes: { id: string; rotulo: string }[]; cancelar: () => void; guardado: () => void;
}) {
  const outro = "fornecedor_id" in fixo ? "artigo_id" : "fornecedor_id";
  const [escolhido, setEscolhido] = useState("");
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(async (a, fd) => {
    const r = await guardarPreco(a, fd);
    if (r.ok) guardado();
    return r;
  }, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="grid items-end gap-3 rounded border border-line p-3 sm:grid-cols-12">
      {Object.entries(fixo).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="sm:col-span-4">
        <label className="rotulo" htmlFor="p-outro">{outro === "artigo_id" ? "Artigo *" : "Fornecedor *"}</label>
        {l ? <><input type="hidden" name={outro} value={l.id} /><input id="p-outro" readOnly value={l.codigo ? `${l.codigo} · ${l.nome}` : l.nome} className="campo" /></>
          : <Pesquisa id="p-outro" name={outro} opcoes={opcoes} valor={escolhido} onChange={setEscolhido} required />}
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="p-ref">Ref. do fornecedor</label>
        <input id="p-ref" name="referencia_fornecedor" defaultValue={l?.referencia_fornecedor ?? ""} maxLength={50} className="campo font-mono" />
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="p-preco">Preço (€, sem IVA) *</label>
        <input id="p-preco" name="preco" required inputMode="decimal" defaultValue={dec(l?.preco)} className="campo" />
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="p-desc">Desconto %</label>
        <input id="p-desc" name="desconto_pct" inputMode="decimal" defaultValue={dec(l?.desconto_pct || null)} className="campo" />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn" disabled={pendente}>{pendente ? "…" : l ? "Guardar" : "+ Preço"}</button>
        {l && <button type="button" className="text-sm text-muted underline" onClick={cancelar}>Cancelar</button>}
      </div>
      {estado.erro && <p className="text-sm text-negative sm:col-span-12" role="alert">{estado.erro}</p>}
    </form>
  );
}

function Remover({ campos, nome }: { campos: Record<string, string>; nome: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(apagarPreco, {});
  const [confirmar, setConfirmar] = useState(false);
  return (
    <form action={acao} className="inline">
      {Object.entries(campos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {confirmar ? <><button className="text-sm font-semibold text-negative underline" disabled={pendente}>Sim, remover</button> <button type="button" className="text-sm text-muted underline" onClick={() => setConfirmar(false)}>Cancelar</button></>
        : <button type="button" className="text-sm text-muted hover:text-negative" onClick={() => setConfirmar(true)} aria-label={`Remover o preço de ${nome}`}>Remover</button>}
      {estado.erro && <span className="block text-sm text-negative" role="alert">{estado.erro}</span>}
    </form>
  );
}

// ---------- Carregar Excel ----------

const n = (v: number, um: string, varios: string) => `${v} ${v === 1 ? um : varios}`;

/** Larga-se o Excel, a app mostra o que vai mudar e só grava depois de confirmar. */
export function ImportarArtigos({ fornecedorId, familias }: { fornecedorId?: string; familias?: { codigo: string; nome: string }[] }) {
  const [ficheiro, setFicheiro] = useState<File | null>(null);
  const [familia, setFamilia] = useState("");
  const [r, setR] = useState<ResultadoLista | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [arrastar, setArrastar] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  async function enviar(f: File, fam: string, gravar: boolean) {
    setFicheiro(f); setOcupado(true);
    if (!gravar) setR(null);
    try {
      if (f.size > 4 * 1024 * 1024) { setR({ erro: "O ficheiro tem mais de 4 MB." }); return; }
      const fd = new FormData();
      fd.set("ficheiro", f);
      if (fornecedorId) fd.set("fornecedor_id", fornecedorId);
      if (fam) fd.set("familia", fam);
      if (gravar) fd.set("gravar", "sim");
      setR(await importarArtigos(fd));
    } catch {
      setR({ erro: gravar ? "Não foi possível gravar. Escolha o ficheiro outra vez." : "Não foi possível ler o ficheiro. Escolha-o outra vez." });
    } finally {
      setOcupado(false);
    }
  }

  const ok = r && !("erro" in r) ? r : null;
  const mudancas = ok ? ok.n_novos + ok.atualizados + ok.precos_novos : 0;
  const resumo = ok && [
    ok.n_novos && n(ok.n_novos, "artigo novo", "artigos novos"),
    ok.precos_novos && n(ok.precos_novos, "preço novo", "preços novos"),
    ok.atualizados && n(ok.atualizados, fornecedorId ? "preço atualizado" : "artigo atualizado", fornecedorId ? "preços atualizados" : "artigos atualizados"),
    ok.iguais && n(ok.iguais, "sem alterações", "sem alterações"),
    ok.sem_preco && n(ok.sem_preco, "linha sem preço, ignorada", "linhas sem preço, ignoradas"),
  ].filter(Boolean).join(" · ");

  return (
    <div onDragOver={(e) => { e.preventDefault(); setArrastar(true); }} onDragLeave={() => setArrastar(false)}
      onDrop={(e) => { e.preventDefault(); setArrastar(false); const f = e.dataTransfer.files?.[0]; if (f && !ocupado) enviar(f, familia, false); }}
      className={`cartao space-y-3 border-2 border-dashed ${arrastar ? "border-brand bg-brand-tint" : "border-line"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{ocupado ? "A ler o Excel…" : fornecedorId ? "Largue aqui o Excel com os preços do fornecedor" : "Largue aqui o Excel com os artigos"}</p>
          <p className="text-sm text-muted">{fornecedorId ? "O que já existe é atualizado; o que não existe é criado também na lista geral." : "O que já existe é atualizado; o que não existe é criado."} Vê primeiro o que muda e só depois grava.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {familias && (
            <div>
              <label className="rotulo" htmlFor="imp-familia">Família dos artigos novos sem família</label>
              <select id="imp-familia" value={familia} disabled={ocupado} className="campo w-56"
                onChange={(e) => { setFamilia(e.target.value); if (ficheiro && ok && !ok.gravado) enviar(ficheiro, e.target.value, false); }}>
                <option value="">— a do ficheiro —</option>
                {familias.map((f) => <option key={f.codigo} value={f.codigo}>{f.codigo} · {f.nome}</option>)}
              </select>
            </div>
          )}
          <button type="button" className="btn-sec" disabled={ocupado} onClick={() => entrada.current?.click()}>Carregar Excel</button>
        </div>
        <input ref={entrada} type="file" className="hidden" accept=".xlsx,.xlsm,.csv" aria-label="Excel de artigos" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) enviar(f, familia, false); }} />
      </div>
      {r && "erro" in r && <p className="text-sm text-negative" role="alert">{r.erro}</p>}
      {ok && (
        <div className="space-y-2 rounded border border-line p-3 text-sm" role="status">
          <p className="font-semibold">{ok.gravado ? "Gravado" : ficheiro?.name}: {resumo || "nada para gravar"}</p>
          {!!ok.novos.length && !ok.gravado && (
            <details><summary className="cursor-pointer">Ver os artigos novos</summary>
              <ul className="mt-1 max-h-48 overflow-y-auto">{ok.novos.map((x) => <li key={x}>{x}</li>)}{ok.n_novos > ok.novos.length && <li>e mais {ok.n_novos - ok.novos.length}</li>}</ul>
            </details>
          )}
          {!!ok.n_erros && (
            <div className="text-negative">
              <p>{ok.gravado ? "Ficaram de fora" : "Vão ficar de fora"} {n(ok.n_erros, "linha com erro", "linhas com erro")}:</p>
              <ul className="max-h-48 overflow-y-auto">{ok.erros.map((e) => <li key={e.linha}>Linha {e.linha}: {e.erro}</li>)}{ok.n_erros > ok.erros.length && <li>e mais {ok.n_erros - ok.erros.length}</li>}</ul>
            </div>
          )}
          {!ok.gravado && (
            <div className="flex flex-wrap items-center gap-3">
              {mudancas > 0 && <button type="button" className="btn" disabled={ocupado} onClick={() => ficheiro && enviar(ficheiro, familia, true)}>Gravar</button>}
              <button type="button" className="text-sm text-muted underline" disabled={ocupado} onClick={() => setR(null)}>Cancelar</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
