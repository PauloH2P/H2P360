"use client";

import { useActionState, useMemo, useState, type ReactNode } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import {
  adicionarLinha, duplicarDocumento, editarLinha, guardarDocumento, guardarSerie, guardarTipoDocumentoEmitido, importarLinhas, importarXls,
  mudarEstadoDocumento, registarCodigoAt, removerLinha, transformarDocumento,
} from "@/app/(app)/docs-acoes";
import { NATUREZAS, TIPOS_ENTIDADE, seriePara } from "@/lib/documentos";
import { qtd } from "@/lib/compras";
import { semReiniciar } from "@/lib/formulario";

type Acao = (s: Resultado, fd: FormData) => Promise<Resultado>;
type Opcao = { id: string; nome: string };

function Msg({ e }: { e: Resultado }) {
  return (
    <>
      {e.erro && <p className="text-sm text-negative" role="alert">{e.erro}</p>}
      {e.ok && <p className="text-sm text-positive">{e.ok}</p>}
    </>
  );
}

function Campo({ id, rotulo, children, largo }: { id: string; rotulo: string; children: ReactNode; largo?: boolean }) {
  return (
    <div className={largo ? "sm:col-span-2" : undefined}>
      <label className="rotulo" htmlFor={id}>{rotulo}</label>
      {children}
    </div>
  );
}

const dec = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));

/** Botão de ação sobre o documento, com confirmação opcional. */
export function BotaoDoc({ acao, campos, texto, sec, confirmar }: {
  acao: "estado" | "removerLinha" | "duplicar"; campos: Record<string, string>; texto: string; sec?: boolean; confirmar?: string;
}) {
  const fn: Acao = { estado: mudarEstadoDocumento, removerLinha, duplicar: duplicarDocumento }[acao];
  const [estado, exec, pendente] = useActionState<Resultado, FormData>(fn, {});
  const [aConfirmar, setAConfirmar] = useState(false);
  return (
    <form action={exec} onSubmit={() => setAConfirmar(false)} className="inline-flex flex-col items-start gap-1">
      {Object.entries(campos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {confirmar && !aConfirmar ? (
        <button type="button" className={sec ? "btn-sec" : "btn"} onClick={() => setAConfirmar(true)}>{texto}</button>
      ) : (
        <span className="inline-flex flex-wrap items-center gap-2">
          {confirmar && <span className="text-sm">{confirmar}</span>}
          <button className={sec ? "btn-sec" : "btn"} disabled={pendente}>{pendente ? "…" : confirmar ? "Sim, " + texto.toLowerCase() : texto}</button>
          {confirmar && <button type="button" className="text-sm text-muted underline" onClick={() => setAConfirmar(false)}>Cancelar</button>}
        </span>
      )}
      <Msg e={estado} />
    </form>
  );
}

/** Requisição → encomenda, encomenda → fatura de compra. A requisição não tem fornecedor: escolhe-se aqui. */
export function FormTransformar({ documentoId, para, fornecedores }: { documentoId: string; para: string; fornecedores?: Opcao[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(transformarDocumento, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="documento_id" value={documentoId} />
      {fornecedores && (
        <Campo id="tr-fornecedor" rotulo="Fornecedor *">
          <select id="tr-fornecedor" name="fornecedor_id" required defaultValue="" className="campo">
            <option value="" disabled>Escolha…</option>
            {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </Campo>
      )}
      <button className="btn" disabled={pendente}>{pendente ? "A criar…" : `Transformar em ${para.toLowerCase()}`}</button>
      <Msg e={estado} />
    </form>
  );
}

// ---------- Cabeçalho ----------

export type TipoOpcao = { id: string; codigo: string | null; nome: string; tipo_entidade: string; natureza: string; obriga_morada_descarga: boolean; series: string[] };
export type SerieOpcao = { id: string; nome: string; data_inicio: string | null; data_fim: string | null; ativo: boolean };
export type CabecalhoDoc = {
  id: string; tipo_id: string; serie_id: string; data: string; obra_id: string; cliente_id: string | null; fornecedor_id: string | null;
  morada_descarga_id: string | null; responsavel_id: string | null; observacoes: string | null;
};

/** Início do transporte e matrícula (guias de transporte). */
export function CamposTransporte({ inicio, matricula, matriculas }: { inicio?: string | null; matricula?: string | null; matriculas: string[] }) {
  return (
    <>
      <Campo id="inicio_transporte" rotulo="Início do transporte *">
        <input id="inicio_transporte" name="inicio_transporte" type="datetime-local" required defaultValue={inicio ?? ""} className="campo" />
      </Campo>
      <Campo id="matricula" rotulo="Matrícula da viatura">
        <input id="matricula" name="matricula" list="matriculas" maxLength={15} defaultValue={matricula ?? ""} autoComplete="off" className="campo uppercase" />
        <datalist id="matriculas">{matriculas.map((m) => <option key={m} value={m} />)}</datalist>
      </Campo>
    </>
  );
}

/** Código que a AT deu à guia, enquanto o envio automático pelo TOConline não está ligado. */
export function FormCodigoAt({ documentoId, codigo }: { documentoId: string; codigo: string | null }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(registarCodigoAt, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="documento_id" value={documentoId} />
      <Campo id="at_codigo" rotulo="Código da AT"><input id="at_codigo" name="at_codigo" maxLength={40} defaultValue={codigo ?? ""} autoComplete="off" className="campo font-mono" /></Campo>
      <button className="btn-sec" disabled={pendente}>{pendente ? "A guardar…" : "Guardar código"}</button>
      <Msg e={estado} />
    </form>
  );
}

export function FormDocumento({ d, tipos, series, obras, fornecedores, clientes, moradas, responsaveis, inicial, guia, matriculas = [] }: {
  d?: CabecalhoDoc; tipos: TipoOpcao[]; series: SerieOpcao[]; obras: { id: string; codigo: string; nome: string }[];
  fornecedores: Opcao[]; clientes: Opcao[]; moradas: { id: string; descricao: string; obra_id: string | null }[]; responsaveis: Opcao[];
  inicial?: { tipo?: string; obra?: string; fornecedor?: string; eu?: string };
  guia?: { morada_carga_id: string | null; inicio_transporte: string | null; matricula: string | null } | null; matriculas?: string[];
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarDocumento, {});
  const hojeIso = new Date().toISOString().slice(0, 10);
  const [tipoId, setTipoId] = useState(d?.tipo_id ?? inicial?.tipo ?? tipos[0]?.id ?? "");
  const [obraId, setObraId] = useState(d?.obra_id ?? inicial?.obra ?? "");
  const [data, setData] = useState(d?.data ? String(d.data).slice(0, 10) : hojeIso);
  const tipo = tipos.find((t) => t.id === tipoId);
  const seriesTipo = useMemo(() => series.filter((s) => tipo?.series.includes(s.id) && (s.ativo || s.id === d?.serie_id)), [series, tipo, d?.serie_id]);
  const serieOmissao = d?.serie_id ?? seriePara(seriesTipo, data)?.id ?? "";
  const moradasObra = moradas.filter((m) => !m.obra_id || m.obra_id === obraId || m.id === d?.morada_descarga_id);
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-2">
      {d && <input type="hidden" name="id" value={d.id} />}
      <Campo id="tipo_documento_id" rotulo="Tipo de documento *">
        <select id="tipo_documento_id" name="tipo_documento_id" value={tipoId} onChange={(e) => setTipoId(e.target.value)} disabled={!!d} className="campo">
          {tipos.map((t) => <option key={t.id} value={t.id}>{t.codigo ? `${t.codigo} · ` : ""}{t.nome}</option>)}
        </select>
        {d && <input type="hidden" name="tipo_documento_id" value={tipoId} />}
      </Campo>
      <Campo id="serie_id" rotulo="Série *">
        <select id="serie_id" name="serie_id" key={`${tipoId}-${serieOmissao}`} defaultValue={serieOmissao} disabled={!!d} className="campo">
          {!seriesTipo.length && <option value="">Sem séries para este tipo</option>}
          {seriesTipo.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
        {d && <input type="hidden" name="serie_id" value={d.serie_id} />}
      </Campo>
      <Campo id="obra_id" rotulo="Obra *">
        <select id="obra_id" name="obra_id" required value={obraId} onChange={(e) => setObraId(e.target.value)} className="campo">
          <option value="" disabled>Escolha…</option>
          {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
        </select>
      </Campo>
      <Campo id="data" rotulo="Data">
        <input id="data" name="data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="campo" />
      </Campo>
      {tipo?.tipo_entidade === "fornecedores" && (
        <Campo id="fornecedor_id" rotulo="Fornecedor *">
          <select id="fornecedor_id" name="fornecedor_id" required defaultValue={d?.fornecedor_id ?? inicial?.fornecedor ?? ""} className="campo">
            <option value="" disabled>Escolha…</option>
            {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </Campo>
      )}
      {tipo?.tipo_entidade === "clientes" && (
        <Campo id="cliente_id" rotulo="Cliente *">
          <select id="cliente_id" name="cliente_id" required defaultValue={d?.cliente_id ?? ""} className="campo">
            <option value="" disabled>Escolha…</option>
            {clientes.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </Campo>
      )}
      {tipo?.natureza === "transporte" && (
        <>
          <Campo id="morada_carga_id" rotulo="Morada de carga *">
            <select id="morada_carga_id" name="morada_carga_id" required defaultValue={guia?.morada_carga_id ?? ""} className="campo">
              <option value="" disabled>Escolha…</option>
              {moradas.map((m) => <option key={m.id} value={m.id}>{m.descricao}</option>)}
            </select>
          </Campo>
          <CamposTransporte inicio={guia?.inicio_transporte} matricula={guia?.matricula} matriculas={matriculas} />
        </>
      )}
      <Campo id="morada_descarga_id" rotulo={`Morada de descarga${tipo?.obriga_morada_descarga ? " *" : ""}`}>
        <select id="morada_descarga_id" name="morada_descarga_id" defaultValue={d?.morada_descarga_id ?? ""} className="campo">
          <option value="">— nenhuma —</option>
          {moradasObra.map((m) => <option key={m.id} value={m.id}>{m.descricao}</option>)}
        </select>
      </Campo>
      <Campo id="responsavel_id" rotulo="Responsável da obra">
        <select id="responsavel_id" name="responsavel_id" defaultValue={d?.responsavel_id ?? inicial?.eu ?? ""} className="campo">
          <option value="">— ninguém —</option>
          {responsaveis.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
        </select>
      </Campo>
      <Campo id="observacoes" rotulo="Observações" largo>
        <textarea id="observacoes" name="observacoes" rows={2} defaultValue={d?.observacoes ?? ""} className="campo" />
      </Campo>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn" disabled={pendente || !seriesTipo.length}>{pendente ? "A guardar…" : d ? "Guardar documento" : "Criar documento"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

// ---------- Linhas ----------

type ArtigoOpcao = { id: string; referencia: string; designacao: string; unidade: string; preco_custo: number | null; do_fornecedor?: { preco: number; desconto_pct: number; referencia: string | null } };

export function FormLinhaDoc({ documentoId, artigos, unidades, ivaPadrao = 23 }: { documentoId: string; artigos: ArtigoOpcao[]; unidades: string[]; ivaPadrao?: number }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(adicionarLinha, {});
  const [ref, setRef] = useState("");
  const k = ref.trim().toLowerCase();
  const a = artigos.find((x) => x.referencia.toLowerCase() === k) ?? (k ? artigos.find((x) => x.do_fornecedor?.referencia?.toLowerCase() === k) : undefined);
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-2 sm:grid-cols-8">
      <input type="hidden" name="documento_id" value={documentoId} />
      <input type="hidden" name="artigo_id" value={a?.id ?? ""} />
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="l-referencia">Referência</label>
        <input id="l-referencia" name="referencia" list="lista-artigos" value={ref} onChange={(e) => setRef(e.target.value)} className="campo font-mono" autoComplete="off" />
        <datalist id="lista-artigos">{artigos.map((x) => <option key={x.id} value={x.referencia}>{x.designacao}</option>)}</datalist>
      </div>
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="l-designacao">Designação{a ? " (vazio = do artigo)" : " *"}</label>
        <input id="l-designacao" name="designacao" required={!a} placeholder={a?.designacao ?? ""} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="l-quantidade">Quantidade *</label>
        <input id="l-quantidade" name="quantidade" inputMode="decimal" required className="campo" />
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="l-unidade">Unidade</label>
        <select id="l-unidade" name="unidade" key={a?.unidade ?? "un"} defaultValue={a?.unidade ?? "un"} className="campo">
          {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="l-preco">Preço unit. (€){a?.do_fornecedor ? " · do fornecedor" : ""}</label>
        <input id="l-preco" name="preco_unitario" inputMode="decimal" placeholder={a?.do_fornecedor ? dec(a.do_fornecedor.preco) : a?.preco_custo != null ? dec(a.preco_custo) : "0,00"} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="l-desconto">Desc. %</label>
        <input id="l-desconto" name="desconto_pct" inputMode="decimal" placeholder={dec(a?.do_fornecedor?.desconto_pct ?? 0)} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="l-iva">IVA %</label>
        <input id="l-iva" name="iva_pct" inputMode="decimal" defaultValue={dec(ivaPadrao)} className="campo" />
      </div>
      <div className="flex items-end sm:col-span-4">
        <button className="btn-sec w-full" disabled={pendente}>{pendente ? "…" : "+ Adicionar linha"}</button>
      </div>
      <div className="sm:col-span-8"><Msg e={estado} /></div>
    </form>
  );
}

/** Edição rápida de quantidade, preço, desconto e IVA de uma linha. */
export function EditarLinha({ documentoId, l }: { documentoId: string; l: { id: string; quantidade: number; preco_unitario: number; desconto_pct: number; iva_pct: number } }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(editarLinha, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="documento_id" value={documentoId} />
      <input type="hidden" name="linha_id" value={l.id} />
      {([["quantidade", "Qtd.", l.quantidade], ["preco_unitario", "Preço", l.preco_unitario], ["desconto_pct", "Desc. %", l.desconto_pct], ["iva_pct", "IVA %", l.iva_pct]] as const).map(([n, r, v]) => (
        <div key={n} className="w-24">
          <label className="rotulo" htmlFor={`e-${n}-${l.id}`}>{r}</label>
          <input id={`e-${n}-${l.id}`} name={n} inputMode="decimal" defaultValue={dec(v)} className="campo" />
        </div>
      ))}
      <button className="btn-sec" disabled={pendente}>{pendente ? "…" : "Guardar"}</button>
      <Msg e={estado} />
    </form>
  );
}

export type LinhaPendente = {
  id: string; documento_id: string; numero: string; tipo_nome: string; entidade: string | null; referencia: string | null;
  designacao: string; unidade: string; quantidade: number; qtd_satisfeita: number; qtd_pendente: number;
};

/** Importar linhas de outros documentos fechados da mesma obra. */
export function FormImportarLinhas({ documentoId, linhas }: { documentoId: string; linhas: LinhaPendente[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(importarLinhas, {});
  const docs = [...new Map(linhas.map((l) => [l.documento_id, l])).values()];
  if (!linhas.length) return <div className="space-y-1"><Msg e={estado} /><p className="text-sm text-muted">Não há documentos fechados desta obra com quantidades pendentes.</p></div>;
  return (
    <form onSubmit={semReiniciar(acao)} className="space-y-3">
      <input type="hidden" name="documento_id" value={documentoId} />
      {docs.map((d) => (
        <div key={d.documento_id} className="overflow-x-auto rounded border border-line">
          <div className="bg-surface-100 px-3 py-2 text-sm font-semibold">{d.numero} · {d.tipo_nome}{d.entidade && <span className="font-normal text-muted"> · {d.entidade}</span>}</div>
          <table className="tabela">
            <thead><tr><th>Selecionar</th><th>Ref.</th><th>Designação</th><th>Un.</th><th className="text-right">Encomendada</th><th className="text-right">Satisfeita</th><th className="text-right">Pendente</th><th>A receber</th></tr></thead>
            <tbody>
              {linhas.filter((l) => l.documento_id === d.documento_id).map((l) => (
                <tr key={l.id}>
                  <td><input type="checkbox" name="sel" value={l.id} defaultChecked aria-label={`Selecionar ${l.designacao}`} /></td>
                  <td className="font-mono text-xs">{l.referencia ?? ""}</td>
                  <td className="min-w-48">{l.designacao}</td>
                  <td className="text-xs">{l.unidade}</td>
                  <td className="text-right tabular-nums">{qtd(l.quantidade)}</td>
                  <td className="text-right tabular-nums">{qtd(l.qtd_satisfeita)}</td>
                  <td className="text-right tabular-nums font-semibold">{qtd(l.qtd_pendente)}</td>
                  <td><input name={`q_${l.id}`} inputMode="decimal" defaultValue={dec(l.qtd_pendente)} className="campo w-24" aria-label={`A receber de ${l.designacao}`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="agrupar" value="sim" /> Agrupar linhas iguais numa só linha, mantendo todas as origens</label>
      <div className="flex items-center gap-3">
        <button className="btn" disabled={pendente}>{pendente ? "A importar…" : "Importar linhas"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

export function FormImportarXls({ documentoId }: { documentoId: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(importarXls, {});
  return (
    <form action={acao} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="documento_id" value={documentoId} />
      <div>
        <label className="rotulo" htmlFor="x-ficheiro">Ficheiro Excel *</label>
        <input id="x-ficheiro" name="ficheiro" type="file" required accept=".xlsx,.xlsm,.csv" className="campo" />
      </div>
      <div className="w-36">
        <label className="rotulo" htmlFor="x-iva">Taxa de IVA (%) *</label>
        <input id="x-iva" name="iva_pct" inputMode="decimal" required defaultValue="23" className="campo" />
      </div>
      <button className="btn-sec" disabled={pendente}>{pendente ? "A importar…" : "Importar linhas XLS"}</button>
      <a href="/documentos-emitidos/modelo" download className="btn-sec">Descarregar modelo Excel</a>
      <p className="w-full text-xs text-muted">Colunas reconhecidas: Referência, Designação, Quantidade, Unidade, Preço unitário, Desconto %. Até 5 MB e 500 linhas.</p>
      <div className="w-full"><Msg e={estado} /></div>
    </form>
  );
}

// ---------- Conf. Documentos e Séries ----------

export function FormTipoDocumentoEmitido({ t, series }: {
  t?: { id: string; codigo: string | null; nome: string; tipo_entidade: string; natureza: string; movimenta_stock: boolean; permite_template: boolean;
    obriga_morada_descarga: boolean; numero_com_obra: boolean; ativo: boolean; ordem: number; series: string[] };
  series: { id: string; nome: string }[];
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarTipoDocumentoEmitido, {});
  const k = t?.id ?? "novo";
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-4">
      {t && <input type="hidden" name="id" value={t.id} />}
      <Campo id={`t-codigo-${k}`} rotulo="Código"><input id={`t-codigo-${k}`} name="codigo" defaultValue={t?.codigo ?? ""} className="campo font-mono" /></Campo>
      <div className="sm:col-span-2"><Campo id={`t-nome-${k}`} rotulo="Nome do documento *"><input id={`t-nome-${k}`} name="nome" required defaultValue={t?.nome} className="campo" /></Campo></div>
      <Campo id={`t-ordem-${k}`} rotulo="Ordem"><input id={`t-ordem-${k}`} name="ordem" inputMode="numeric" defaultValue={t?.ordem ?? 0} className="campo" /></Campo>
      <Campo id={`t-ent-${k}`} rotulo="Tipo de entidade *">
        <select id={`t-ent-${k}`} name="tipo_entidade" defaultValue={t?.tipo_entidade ?? "fornecedores"} className="campo">
          {Object.entries(TIPOS_ENTIDADE).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select>
      </Campo>
      <Campo id={`t-nat-${k}`} rotulo="Papel no circuito">
        <select id={`t-nat-${k}`} name="natureza" defaultValue={t?.natureza ?? "outro"} className="campo">
          {Object.entries(NATUREZAS).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select>
      </Campo>
      <Campo id={`t-ativo-${k}`} rotulo="Estado">
        <select id={`t-ativo-${k}`} name="ativo" defaultValue={t && !t.ativo ? "nao" : "sim"} className="campo">
          <option value="sim">Ativo</option><option value="nao">Inativo</option>
        </select>
      </Campo>
      <div className="flex flex-col justify-end gap-1 text-sm">
        {([["movimenta_stock", "Movimenta stock"], ["permite_template", "Permite template"], ["obriga_morada_descarga", "Obriga a morada de descarga"], ["numero_com_obra", "Obra no número (ENC IT120/0005)"]] as const).map(([n, r]) => (
          <label key={n} className="flex items-center gap-2"><input type="checkbox" name={n} value="sim" defaultChecked={!!t?.[n]} /> {r}</label>
        ))}
      </div>
      <fieldset className="sm:col-span-4">
        <legend className="rotulo">Séries</legend>
        <div className="flex flex-wrap gap-3 text-sm">
          {series.map((s) => <label key={s.id} className="flex items-center gap-1"><input type="checkbox" name="series" value={s.id} defaultChecked={t ? t.series.includes(s.id) : true} /> {s.nome}</label>)}
        </div>
      </fieldset>
      <div className="flex items-center gap-3 sm:col-span-4">
        <button className={t ? "btn-sec" : "btn"} disabled={pendente}>{pendente ? "…" : t ? "Guardar" : "Criar tipo"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

export function FormSerie({ s }: { s?: { id: string; nome: string; data_inicio: string | null; data_fim: string | null; ativo: boolean } }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarSerie, {});
  const k = s?.id ?? "nova";
  const d = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : "");
  return (
    <form onSubmit={semReiniciar(acao)} className="flex flex-wrap items-end gap-2">
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="w-28"><label className="rotulo" htmlFor={`s-nome-${k}`}>Nome *</label><input id={`s-nome-${k}`} name="nome" required defaultValue={s?.nome} className="campo" placeholder="2028" /></div>
      <div><label className="rotulo" htmlFor={`s-ini-${k}`}>Data início</label><input id={`s-ini-${k}`} name="data_inicio" type="date" defaultValue={d(s?.data_inicio)} className="campo" /></div>
      <div><label className="rotulo" htmlFor={`s-fim-${k}`}>Data fim</label><input id={`s-fim-${k}`} name="data_fim" type="date" defaultValue={d(s?.data_fim)} className="campo" /></div>
      <div>
        <label className="rotulo" htmlFor={`s-ativo-${k}`}>Estado</label>
        <select id={`s-ativo-${k}`} name="ativo" defaultValue={s && !s.ativo ? "nao" : "sim"} className="campo"><option value="sim">Ativa</option><option value="nao">Inativa</option></select>
      </div>
      <button className={s ? "btn-sec" : "btn"} disabled={pendente}>{pendente ? "…" : s ? "Guardar" : "+ Criar série"}</button>
      <Msg e={estado} />
    </form>
  );
}
