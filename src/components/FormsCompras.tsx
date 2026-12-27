"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import {
  apagarUnidade, guardarArtigo, guardarConfiguracao, guardarFamilia, guardarFornecedor, guardarMorada, guardarUnidade, marcarTiposFornecedores,
} from "@/app/(app)/compras-acoes";
import { TIPOS_FORNECEDOR, UNIDADES, type TipoFornecedor } from "@/lib/compras";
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
  acao: "apagarUnidade"; campos: Record<string, string>; texto: string; sec?: boolean; confirmar?: string;
}) {
  const fn: Acao = { apagarUnidade }[acao];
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
  ativo: boolean; notas: string | null; tipos: TipoFornecedor[]; familias: string[];
};

function CaixasTipos({ tipos }: { tipos?: TipoFornecedor[] }) {
  return Object.entries(TIPOS_FORNECEDOR).map(([v, r]) => (
    <label key={v} className="inline-flex items-center gap-1 rounded-full border border-line-strong px-3 py-1 text-sm">
      <input type="checkbox" name="tipos" value={v} defaultChecked={tipos?.includes(v as TipoFornecedor)} /> {r}
    </label>
  ));
}

const FORM_TIPOS = "marcar-tipos";

/** Barra para dar ou retirar tipos aos fornecedores marcados na lista (as caixas usam form="marcar-tipos"). */
export function FormTiposFornecedores() {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(marcarTiposFornecedores, {});
  return (
    <form id={FORM_TIPOS} action={acao} className="cartao flex flex-wrap items-center gap-2">
      <span className="text-sm">Tipo dos fornecedores marcados:</span>
      <CaixasTipos />
      <button name="modo" value="acrescentar" className="btn-sec" disabled={pendente}>Acrescentar</button>
      <button name="modo" value="retirar" className="btn-sec" disabled={pendente}>Retirar</button>
      <Msg e={estado} />
    </form>
  );
}

/** Caixa do cabeçalho: marca ou desmarca todos os fornecedores da lista. */
export function MarcarTodos() {
  return (
    <input type="checkbox" aria-label="Marcar todos" onChange={(e) => {
      const marcar = e.currentTarget.checked;
      document.querySelectorAll<HTMLInputElement>(`input[name=ids][form=${FORM_TIPOS}]`).forEach((c) => { c.checked = marcar; });
    }} />
  );
}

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
        <legend className="rotulo">Tipo de fornecedor (pode escolher vários)</legend>
        <div className="flex flex-wrap gap-2"><CaixasTipos tipos={f?.tipos} /></div>
      </fieldset>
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
  id: string; referencia: string; designacao: string; familia_codigo: string | null; unidade: string; marca: string | null;
  preco_custo: number | null; preco1: number | null; preco2: number | null; preco3: number | null;
  visivel_app: boolean; ativo: boolean;
};
const dec = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));

export function FormArtigo({ a, familias, unidades = [...UNIDADES] }: {
  a?: ArtigoForm; familias: { codigo: string; nome: string }[]; unidades?: string[];
}) {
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
          {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </Campo>
      <Campo id="marca" rotulo="Marca"><input id="marca" name="marca" defaultValue={a?.marca ?? ""} className="campo" /></Campo>
      <Campo id="preco_custo" rotulo="Últ. preço de custo (€, sem IVA)">
        <input id="preco_custo" name="preco_custo" inputMode="decimal" defaultValue={dec(a?.preco_custo)} className="campo" />
      </Campo>
      <div className="grid grid-cols-3 gap-2 sm:col-span-2">
        {(["preco1", "preco2", "preco3"] as const).map((k, i) => (
          <Campo key={k} id={k} rotulo={`Preço ${i + 1} (€)`}>
            <input id={k} name={k} inputMode="decimal" defaultValue={dec(a?.[k])} className="campo" />
          </Campo>
        ))}
      </div>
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

// ---------- Unidades de medida ----------

export function FormUnidade({ u }: { u?: { codigo: string; designacao: string } }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarUnidade, {});
  const k = u?.codigo ?? "nova";
  return (
    <form onSubmit={semReiniciar(acao)} className="flex flex-wrap items-end gap-2">
      <div className="w-28">
        <label className="rotulo" htmlFor={`u-c-${k}`}>Código</label>
        {u ? <><input type="hidden" name="codigo" value={u.codigo} /><input id={`u-c-${k}`} value={u.codigo} readOnly className="campo font-mono" /></>
          : <input id={`u-c-${k}`} name="codigo" required className="campo font-mono" placeholder="m2" />}
      </div>
      <div className="min-w-48 flex-1">
        <label className="rotulo" htmlFor={`u-d-${k}`}>Designação</label>
        <input id={`u-d-${k}`} name="designacao" required defaultValue={u?.designacao} className="campo" />
      </div>
      <button className={u ? "btn-sec" : "btn"} disabled={pendente}>{pendente ? "…" : u ? "Guardar" : "+ Acrescentar"}</button>
      <Msg e={estado} />
    </form>
  );
}

// ---------- Moradas de carga/descarga ----------

export type MoradaForm = {
  id: string; descricao: string; morada: string | null; localidade: string | null; codigo_postal: string | null; distrito: string | null;
  contacto: string | null; telemovel: string | null; email: string | null; codigo_pais: string; pais: string; observacoes: string | null;
  obra_id: string | null; ativo: boolean;
};

export function FormMorada({ m, obras, obraInicial }: { m?: MoradaForm; obras: { id: string; codigo: string; nome: string }[]; obraInicial?: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarMorada, {});
  const t = (id: keyof MoradaForm, rotulo: string, extra: { largo?: boolean; placeholder?: string; type?: string; required?: boolean } = {}) => (
    <Campo id={`m-${id}`} rotulo={rotulo} largo={extra.largo}>
      <input id={`m-${id}`} name={id} type={extra.type ?? "text"} required={extra.required} placeholder={extra.placeholder}
        defaultValue={(m?.[id] as string | null | undefined) ?? ""} className="campo" />
    </Campo>
  );
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-2">
      {m && <input type="hidden" name="id" value={m.id} />}
      {t("descricao", "Descrição *", { largo: true, required: true, placeholder: "Ex.: Estaleiro IE117 · portão sul" })}
      {t("morada", "Morada", { largo: true })}
      {t("codigo_postal", "Código postal", { placeholder: "0000-000" })}
      {t("localidade", "Localidade")}
      {t("distrito", "Distrito")}
      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-1">{t("codigo_pais", "País (código)", { placeholder: "PT" })}</div>
        <div className="col-span-2">{t("pais", "País", { placeholder: "Portugal" })}</div>
      </div>
      {t("contacto", "Contacto (nome)")}
      {t("telemovel", "Telemóvel", { type: "tel" })}
      {t("email", "Email", { type: "email" })}
      <Campo id="m-obra_id" rotulo="Obra (opcional)">
        <select id="m-obra_id" name="obra_id" defaultValue={m?.obra_id ?? obraInicial ?? ""} className="campo">
          <option value="">— nenhuma —</option>
          {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
        </select>
      </Campo>
      <Campo id="m-ativo" rotulo="Estado">
        <select id="m-ativo" name="ativo" defaultValue={m && !m.ativo ? "nao" : "sim"} className="campo">
          <option value="sim">Ativa</option><option value="nao">Inativa</option>
        </select>
      </Campo>
      <Campo id="m-observacoes" rotulo="Observações" largo>
        <textarea id="m-observacoes" name="observacoes" rows={2} defaultValue={m?.observacoes ?? ""} className="campo" />
      </Campo>
      <div className="space-y-2 sm:col-span-2">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : m ? "Guardar" : "Criar morada"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

// ---------- Configurações ----------

export function FormConfiguracao({ c }: {
  c: { chave: string; rotulo: string; ajuda: string; segredo: boolean; valor: string | null; definido: boolean };
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarConfiguracao, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="space-y-2">
      <input type="hidden" name="chave" value={c.chave} />
      <label className="rotulo" htmlFor={`c-${c.chave}`}>{c.rotulo}</label>
      <div className="flex flex-wrap gap-2">
        <input id={`c-${c.chave}`} name="valor" type={c.segredo ? "password" : "text"} autoComplete="off"
          defaultValue={c.segredo ? "" : c.valor ?? ""} placeholder={c.segredo ? (c.definido ? "•••••••• (definida; escreva para substituir)" : "Não definida") : ""}
          className="campo min-w-64 flex-1" />
        <button className="btn" disabled={pendente}>{pendente ? "…" : "Guardar"}</button>
        {c.segredo && c.definido && <button name="limpar" value="sim" className="btn-sec" disabled={pendente}>Remover</button>}
      </div>
      <p className="text-xs text-muted">{c.ajuda}</p>
      <Msg e={estado} />
    </form>
  );
}
