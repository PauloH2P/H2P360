"use client";

import { useActionState, useState } from "react";
import { guardarViatura, registarEventoViatura, trocarViatura, type Resultado } from "@/app/(app)/acoes";
import { ESTADOS_VIATURA, MESES, TIPOS_EVENTO } from "@/lib/frota";
import { semReiniciar } from "@/lib/formulario";

function Msg({ e }: { e: Resultado }) {
  return (
    <>
      {e.erro && <p className="text-sm text-negative">{e.erro}</p>}
      {e.ok && <p className="text-sm text-positive">{e.ok}</p>}
    </>
  );
}

const hoje = () => new Date().toISOString().slice(0, 10);

export function FormEvento({ viaturaId, kmAtual }: { viaturaId: string; kmAtual: number | null }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(registarEventoViatura, {});
  const [tipo, setTipo] = useState("km");
  return (
    <form action={acao} className="space-y-3">
      <input type="hidden" name="viatura_id" value={viaturaId} />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="rotulo" htmlFor={`tipo-${viaturaId}`}>O que aconteceu?</label>
          <select id={`tipo-${viaturaId}`} name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className="campo">
            {Object.entries(TIPOS_EVENTO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor={`data-${viaturaId}`}>Data</label>
          <input id={`data-${viaturaId}`} name="data" type="date" defaultValue={hoje()} className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor={`km-${viaturaId}`}>Km no conta-quilómetros{tipo === "km" && " *"}</label>
          <input id={`km-${viaturaId}`} name="km" inputMode="numeric" required={tipo === "km"} placeholder={kmAtual ? `> ${kmAtual.toLocaleString("pt-PT")}` : ""} className="campo" />
        </div>
        {tipo !== "km" && (
          <div>
            <label className="rotulo" htmlFor={`custo-${viaturaId}`}>Custo (€)</label>
            <input id={`custo-${viaturaId}`} name="custo" inputMode="decimal" className="campo" />
          </div>
        )}
      </div>
      {tipo !== "km" && (
        <div>
          <label className="rotulo" htmlFor={`desc-${viaturaId}`}>Descrição</label>
          <textarea id={`desc-${viaturaId}`} name="descricao" rows={2} className="campo" placeholder="Ex.: revisão na oficina X, trocou óleo e filtros" />
        </div>
      )}
      <button className="btn w-full sm:w-auto" disabled={pendente}>{pendente ? "A enviar…" : "Enviar"}</button>
      <Msg e={estado} />
    </form>
  );
}

const LOCAIS = ["Escritório", "Oficina", "Armazém"];

export function FormTroca({
  viaturaId, colaboradores, atualId, kmAtual, compacto = false,
}: { viaturaId: string; colaboradores: { id: string; nome: string }[]; atualId: string | null; kmAtual: number | null; compacto?: boolean }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(trocarViatura, {});
  const destinos = (
    <>
      <option value="" disabled>{compacto ? "Passar para…" : "Escolha…"}</option>
      <optgroup label="Colaboradores">
        {colaboradores.filter((c) => c.id !== atualId).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </optgroup>
      <optgroup label="Locais">
        {LOCAIS.map((l) => <option key={l} value={`local:${l}`}>{l}</option>)}
      </optgroup>
    </>
  );
  if (compacto) {
    return (
      <form action={acao} className="flex items-center gap-2">
        <input type="hidden" name="viatura_id" value={viaturaId} />
        <select name="destino" required defaultValue="" className="campo min-w-36" aria-label="Passar a viatura para">{destinos}</select>
        <button className="btn-sec py-1.5" disabled={pendente}>{pendente ? "A guardar…" : "Trocar"}</button>
        <Msg e={estado} />
      </form>
    );
  }
  return (
    <form action={acao} className="space-y-3">
      <input type="hidden" name="viatura_id" value={viaturaId} />
      <div>
        <label className="rotulo" htmlFor={`dest-${viaturaId}`}>Passar a viatura para</label>
        <select id={`dest-${viaturaId}`} name="destino" required defaultValue="" className="campo">{destinos}</select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="rotulo" htmlFor={`tkm-${viaturaId}`}>Km na entrega</label>
          <input id={`tkm-${viaturaId}`} name="km" inputMode="numeric" placeholder={kmAtual ? `> ${kmAtual.toLocaleString("pt-PT")}` : ""} className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor={`tnotas-${viaturaId}`}>Notas</label>
          <input id={`tnotas-${viaturaId}`} name="notas" className="campo" placeholder="Ex.: final do dia" />
        </div>
      </div>
      <button className="btn-sec w-full sm:w-auto" disabled={pendente}>{pendente ? "A guardar…" : "Registar troca"}</button>
      <Msg e={estado} />
    </form>
  );
}

type V = Partial<{
  id: string; matricula: string; marca: string | null; modelo: string | null; data_matricula: string | null; mes_iuc: number | null;
  data_aquisicao: string | null; km_aquisicao: number | null; km_atual: number | null; km_proxima_revisao: number | null;
  data_proxima_ipo: string | null; data_seguro: string | null; estado: string; notas: string | null;
}>;

export function FormViatura({ v = {} }: { v?: V }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarViatura, {});
  const campo = (nome: keyof V, rotulo: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="rotulo" htmlFor={`v-${nome}`}>{rotulo}</label>
      <input id={`v-${nome}`} name={nome} defaultValue={v[nome] == null ? "" : String(v[nome])} className="campo" {...props} />
    </div>
  );
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-3">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      {campo("matricula", "Matrícula *", { required: true, placeholder: "AA-00-BB" })}
      {campo("marca", "Marca")}
      {campo("modelo", "Modelo")}
      {campo("data_matricula", "Data da matrícula", { type: "date" })}
      {campo("data_aquisicao", "Data de aquisição", { type: "date" })}
      {campo("km_aquisicao", "Km na aquisição", { inputMode: "numeric" })}
      {campo("km_atual", "Km atuais", { inputMode: "numeric" })}
      {campo("km_proxima_revisao", "Km da próxima revisão", { inputMode: "numeric" })}
      {campo("data_proxima_ipo", "Próxima IPO", { type: "date" })}
      {campo("data_seguro", "Renovação do seguro", { type: "date" })}
      <div>
        <label className="rotulo" htmlFor="v-mes_iuc">Mês do IUC</label>
        <select id="v-mes_iuc" name="mes_iuc" defaultValue={v.mes_iuc ?? ""} className="campo">
          <option value="">—</option>
          {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="v-estado">Estado</label>
        <select id="v-estado" name="estado" defaultValue={v.estado ?? "ativa"} className="campo">
          {Object.entries(ESTADOS_VIATURA).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
      </div>
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="v-notas">Notas</label>
        <textarea id="v-notas" name="notas" defaultValue={v.notas ?? ""} rows={2} className="campo" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-3">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Guardar"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}
