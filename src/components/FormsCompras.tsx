"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import {
  adicionarLinha, apagarGuia, guardarArtigo, guardarEncomenda, guardarFamilia, guardarFornecedor, mudarEstadoEncomenda,
  registarFatura, registarGuia, removerLinha,
} from "@/app/(app)/compras-acoes";
import { UNIDADES, qtd } from "@/lib/compras";
import { semReiniciar } from "@/lib/formulario";
import { BotaoNif } from "@/components/BotaoNif";

type Acao = (s: Resultado, fd: FormData) => Promise<Resultado>;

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

/** Botão que corre uma ação com campos escondidos (ex.: marcar como enviada, remover linha). */
export function BotaoAcao({ acao, campos, texto, sec, confirmar }: {
  acao: "estado" | "removerLinha" | "apagarGuia"; campos: Record<string, string>; texto: string; sec?: boolean; confirmar?: string;
}) {
  const fn: Acao = { estado: mudarEstadoEncomenda, removerLinha, apagarGuia }[acao];
  const [estado, exec, pendente] = useActionState<Resultado, FormData>(fn, {});
  const [aConfirmar, setAConfirmar] = useState(false);
  return (
    <form action={exec} className="inline-flex flex-col items-start gap-1">
      {Object.entries(campos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {confirmar && !aConfirmar ? (
        <button type="button" className={sec ? "btn-sec" : "btn"} onClick={() => setAConfirmar(true)}>{texto}</button>
      ) : (
        <span className="inline-flex flex-wrap items-center gap-2">
          {confirmar && <span className="text-sm">{confirmar}</span>}
          <button className={sec ? "btn-sec" : "btn"} disabled={pendente}>{pendente ? "…" : confirmar ? "Confirmar" : texto}</button>
          {confirmar && <button type="button" className="text-sm text-muted underline" onClick={() => setAConfirmar(false)}>Cancelar</button>}
        </span>
      )}
      <Msg e={estado} />
    </form>
  );
}

// ---------- Famílias ----------

export function FormFamilia({ f }: { f?: { codigo: string; nome: string; ativa: boolean } }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarFamilia, {});
  const k = f?.codigo ?? "nova";
  return (
    <form {...(f ? { onSubmit: semReiniciar(acao) } : { action: acao })} className="flex flex-wrap items-end gap-2">
      <div className="w-28">
        <label className="rotulo sr-only" htmlFor={`fc-${k}`}>Código</label>
        <input id={`fc-${k}`} name="codigo" defaultValue={f?.codigo} readOnly={!!f} required placeholder="Código" className="campo font-mono uppercase" />
      </div>
      <div className="min-w-40 flex-1">
        <label className="rotulo sr-only" htmlFor={`fn-${k}`}>Nome</label>
        <input id={`fn-${k}`} name="nome" defaultValue={f?.nome} required placeholder="Nome da família" className="campo" />
      </div>
      <select name="ativa" defaultValue={f && !f.ativa ? "nao" : "sim"} className="campo w-28" aria-label="Ativa">
        <option value="sim">Ativa</option><option value="nao">Inativa</option>
      </select>
      <button className="btn-sec" disabled={pendente}>{f ? "Guardar" : "+ Acrescentar"}</button>
      <Msg e={estado} />
    </form>
  );
}

// ---------- Fornecedores ----------

type FornecedorForm = {
  id: string; codigo_erp: string | null; nome: string; nif: string | null; email: string | null; telemovel: string | null; telefone: string | null;
  contacto: string | null; morada: string | null; codigo_postal: string | null; localidade: string | null; condicoes_pagamento: string | null;
  ativo: boolean; notas: string | null; familias: string[];
};

export function FormFornecedor({ f, familias }: { f?: FornecedorForm; familias: { codigo: string; nome: string }[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarFornecedor, {});
  const t = (k: keyof FornecedorForm) => (f?.[k] as string | null) ?? "";
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-2">
      {f && <input type="hidden" name="id" value={f.id} />}
      <Campo id="nome" rotulo="Nome *" largo><input id="nome" name="nome" required defaultValue={t("nome")} className="campo" /></Campo>
      <Campo id="nif" rotulo="NIF"><input id="nif" name="nif" inputMode="numeric" defaultValue={t("nif")} className="campo" /><BotaoNif /></Campo>
      <Campo id="codigo_erp" rotulo="N.º no ERP"><input id="codigo_erp" name="codigo_erp" defaultValue={t("codigo_erp")} className="campo" /></Campo>
      <Campo id="email" rotulo="Email (obrigatório se ativo)"><input id="email" name="email" type="email" defaultValue={t("email")} className="campo" /></Campo>
      <Campo id="contacto" rotulo="Pessoa de contacto"><input id="contacto" name="contacto" defaultValue={t("contacto")} className="campo" /></Campo>
      <Campo id="telemovel" rotulo="Telemóvel"><input id="telemovel" name="telemovel" inputMode="tel" defaultValue={t("telemovel")} className="campo" /></Campo>
      <Campo id="telefone" rotulo="Telefone"><input id="telefone" name="telefone" inputMode="tel" defaultValue={t("telefone")} className="campo" /></Campo>
      <Campo id="morada" rotulo="Morada" largo><input id="morada" name="morada" defaultValue={t("morada")} className="campo" /></Campo>
      <Campo id="codigo_postal" rotulo="Código postal"><input id="codigo_postal" name="codigo_postal" placeholder="0000-000" defaultValue={t("codigo_postal")} className="campo" /></Campo>
      <Campo id="localidade" rotulo="Localidade"><input id="localidade" name="localidade" defaultValue={t("localidade")} className="campo" /></Campo>
      <Campo id="condicoes_pagamento" rotulo="Condições de pagamento"><input id="condicoes_pagamento" name="condicoes_pagamento" placeholder="Ex.: 30 dias" defaultValue={t("condicoes_pagamento")} className="campo" /></Campo>
      <Campo id="ativo" rotulo="Estado">
        <select id="ativo" name="ativo" defaultValue={f && !f.ativo ? "nao" : "sim"} className="campo">
          <option value="sim">Ativo</option><option value="nao">Inativo</option>
        </select>
      </Campo>
      <fieldset className="sm:col-span-2">
        <legend className="rotulo">Famílias que fornece (para os pedidos de cotação)</legend>
        {familias.length === 0 && <p className="text-sm text-muted">Ainda não há famílias. Crie-as em Artigos.</p>}
        <div className="flex flex-wrap gap-2">
          {familias.map((x) => (
            <label key={x.codigo} className="inline-flex items-center gap-1 rounded-full border border-line-strong px-3 py-1 text-sm">
              <input type="checkbox" name="familias" value={x.codigo} defaultChecked={f?.familias.includes(x.codigo)} />
              <span className="font-mono text-xs">{x.codigo}</span> {x.nome}
            </label>
          ))}
        </div>
      </fieldset>
      <Campo id="notas" rotulo="Notas" largo><textarea id="notas" name="notas" rows={2} defaultValue={t("notas")} className="campo" /></Campo>
      <div className="sm:col-span-2 space-y-2">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Guardar"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

// ---------- Artigos ----------

type ArtigoForm = {
  id: string; referencia: string; designacao: string; familia_codigo: string | null; unidade: string; preco_custo: number | null;
  visivel_app: boolean; ativo: boolean;
};

export function FormArtigo({ a, familias }: { a?: ArtigoForm; familias: { codigo: string; nome: string }[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarArtigo, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-2">
      {a && <input type="hidden" name="id" value={a.id} />}
      <Campo id="referencia" rotulo="Referência *"><input id="referencia" name="referencia" required defaultValue={a?.referencia} className="campo font-mono" /></Campo>
      <Campo id="familia_codigo" rotulo="Família">
        <select id="familia_codigo" name="familia_codigo" defaultValue={a?.familia_codigo ?? ""} className="campo">
          <option value="">— sem família —</option>
          {familias.map((f) => <option key={f.codigo} value={f.codigo}>{f.codigo} · {f.nome}</option>)}
        </select>
      </Campo>
      <Campo id="designacao" rotulo="Designação *" largo><input id="designacao" name="designacao" required defaultValue={a?.designacao} className="campo" /></Campo>
      <Campo id="unidade" rotulo="Unidade *">
        <select id="unidade" name="unidade" defaultValue={a?.unidade ?? "un"} className="campo">
          {UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </Campo>
      <Campo id="preco_custo" rotulo="Preço de custo (€, sem IVA)">
        <input id="preco_custo" name="preco_custo" inputMode="decimal" defaultValue={a?.preco_custo?.toString().replace(".", ",") ?? ""} className="campo" />
      </Campo>
      <Campo id="visivel_app" rotulo="Nas requisições de obra">
        <select id="visivel_app" name="visivel_app" defaultValue={a && !a.visivel_app ? "nao" : "sim"} className="campo">
          <option value="sim">Visível</option><option value="nao">Escondido</option>
        </select>
      </Campo>
      <Campo id="ativo" rotulo="Estado">
        <select id="ativo" name="ativo" defaultValue={a && !a.ativo ? "nao" : "sim"} className="campo">
          <option value="sim">Ativo</option><option value="nao">Inativo</option>
        </select>
      </Campo>
      <div className="sm:col-span-2 space-y-2">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Guardar"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

// ---------- Encomendas ----------

type Opcao = { id: string; nome: string };
type CabecalhoForm = {
  id: string; obra: { id: string } | null; fornecedor: { id: string }; data: string; data_entrega_prevista: string | null;
  local_entrega: string | null; contacto_obra: string | null; condicoes: string | null; notas: string | null;
};

export function FormEncomenda({ e, obras, fornecedores, obraInicial }: {
  e?: CabecalhoForm; obras: { id: string; codigo: string; nome: string }[]; fornecedores: Opcao[]; obraInicial?: string;
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarEncomenda, {});
  const d = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : "");
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-2">
      {e && <input type="hidden" name="id" value={e.id} />}
      <Campo id="fornecedor_id" rotulo="Fornecedor *">
        <select id="fornecedor_id" name="fornecedor_id" required defaultValue={e?.fornecedor.id ?? ""} className="campo">
          <option value="" disabled>Escolha…</option>
          {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
      </Campo>
      <Campo id="obra_id" rotulo="Obra">
        <select id="obra_id" name="obra_id" defaultValue={e?.obra?.id ?? obraInicial ?? ""} className="campo">
          <option value="">— sem obra (stock / escritório) —</option>
          {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
        </select>
      </Campo>
      <Campo id="data" rotulo="Data"><input id="data" name="data" type="date" defaultValue={d(e?.data) || new Date().toISOString().slice(0, 10)} className="campo" /></Campo>
      <Campo id="data_entrega_prevista" rotulo="Entrega prevista"><input id="data_entrega_prevista" name="data_entrega_prevista" type="date" defaultValue={d(e?.data_entrega_prevista)} className="campo" /></Campo>
      <Campo id="local_entrega" rotulo="Local de entrega"><input id="local_entrega" name="local_entrega" placeholder="Ex.: estaleiro da obra, armazém" defaultValue={e?.local_entrega ?? ""} className="campo" /></Campo>
      <Campo id="contacto_obra" rotulo="Quem recebe"><input id="contacto_obra" name="contacto_obra" placeholder="Nome e telemóvel" defaultValue={e?.contacto_obra ?? ""} className="campo" /></Campo>
      <Campo id="condicoes" rotulo="Condições (pagamento, transporte…)" largo><input id="condicoes" name="condicoes" defaultValue={e?.condicoes ?? ""} className="campo" /></Campo>
      <Campo id="notas" rotulo="Notas" largo><textarea id="notas" name="notas" rows={2} defaultValue={e?.notas ?? ""} className="campo" /></Campo>
      <div className="sm:col-span-2 space-y-2">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : e ? "Guardar" : "Criar encomenda"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

export function FormLinha({ encomendaId, artigos }: {
  encomendaId: string; artigos: { id: string; referencia: string; designacao: string; unidade: string; preco_custo: number | null }[];
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(adicionarLinha, {});
  const [artigo, setArtigo] = useState("");
  const a = artigos.find((x) => x.id === artigo);
  return (
    <form action={acao} className="grid gap-2 sm:grid-cols-6">
      <input type="hidden" name="encomenda_id" value={encomendaId} />
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="artigo_id">Artigo do catálogo</label>
        <select id="artigo_id" name="artigo_id" value={artigo} onChange={(e) => setArtigo(e.target.value)} className="campo">
          <option value="">— texto livre —</option>
          {artigos.map((x) => <option key={x.id} value={x.id}>{x.referencia} · {x.designacao}</option>)}
        </select>
      </div>
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="descricao">Descrição{a ? " (vazio = do artigo)" : " *"}</label>
        <input id="descricao" name="descricao" required={!a} placeholder={a?.designacao ?? ""} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="quantidade">Quantidade *</label>
        <input id="quantidade" name="quantidade" inputMode="decimal" required className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="unidade">Unidade</label>
        <select id="unidade" name="unidade" key={a?.unidade ?? "un"} defaultValue={a?.unidade ?? "un"} className="campo">
          {UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="preco_unitario">Preço unit. (€)</label>
        <input id="preco_unitario" name="preco_unitario" inputMode="decimal" placeholder={a?.preco_custo != null ? String(a.preco_custo).replace(".", ",") : "0,00"} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="desconto_pct">Desconto %</label>
        <input id="desconto_pct" name="desconto_pct" inputMode="decimal" placeholder="0" className="campo" />
      </div>
      <div className="flex items-end sm:col-span-2">
        <button className="btn-sec w-full" disabled={pendente}>{pendente ? "…" : "+ Acrescentar linha"}</button>
      </div>
      <div className="sm:col-span-6"><Msg e={estado} /></div>
    </form>
  );
}

export function FormGuia({ encomendaId, linhas }: {
  encomendaId: string; linhas: { id: string; descricao: string; unidade: string; quantidade: number; recebida: number }[];
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(registarGuia, {});
  const pendentes = linhas.filter((l) => l.recebida < l.quantidade);
  const [tudo, setTudo] = useState(0);
  return (
    <form action={acao} className="space-y-3">
      <input type="hidden" name="encomenda_id" value={encomendaId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Campo id="numero_guia" rotulo="N.º da guia *"><input id="numero_guia" name="numero_guia" required className="campo" /></Campo>
        <Campo id="gdata" rotulo="Data"><input id="gdata" name="data" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="campo" /></Campo>
        <Campo id="gnotas" rotulo="Notas"><input id="gnotas" name="notas" className="campo" /></Campo>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Quantidades recebidas</span>
        <button type="button" className="text-sm text-brand-ink underline" onClick={() => setTudo((n) => n + 1)}>Chegou tudo o que falta</button>
      </div>
      <div className="divide-y divide-line rounded-md border border-line">
        {pendentes.map((l) => (
          <div key={l.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
            <span className="min-w-40 flex-1">{l.descricao}</span>
            <span className="text-xs text-muted tabular-nums">falta {qtd(l.quantidade - l.recebida)} {l.unidade}</span>
            <input key={`${l.id}-${tudo}`} name={`q_${l.id}`} inputMode="decimal" aria-label={`Recebido: ${l.descricao}`}
              defaultValue={tudo ? String(Math.round((l.quantidade - l.recebida) * 1000) / 1000).replace(".", ",") : ""} className="campo w-28 text-right" />
          </div>
        ))}
      </div>
      <button className="btn" disabled={pendente}>{pendente ? "A registar…" : "Registar guia de entrada"}</button>
      <Msg e={estado} />
    </form>
  );
}

export function FormFatura({ encomendaId }: { encomendaId: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(registarFatura, {});
  return (
    <form action={acao} className="grid gap-3 sm:grid-cols-4">
      <input type="hidden" name="encomenda_id" value={encomendaId} />
      <Campo id="fnumero" rotulo="N.º da fatura *"><input id="fnumero" name="numero" required className="campo" /></Campo>
      <Campo id="fdata" rotulo="Data *"><input id="fdata" name="data" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="campo" /></Campo>
      <Campo id="fvalor" rotulo="Valor sem IVA (€) *"><input id="fvalor" name="valor" inputMode="decimal" required className="campo" /></Campo>
      <div className="flex items-end"><button className="btn-sec w-full" disabled={pendente}>{pendente ? "…" : "Registar fatura"}</button></div>
      <div className="sm:col-span-4"><Msg e={estado} /></div>
    </form>
  );
}
