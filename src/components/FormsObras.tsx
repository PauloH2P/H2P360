"use client";

import { useActionState, useState } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import {
  apagarDocumentoAcao, apagarHoras, guardarDocumento, guardarEmpresa, guardarObra, guardarTrabalhador, juntarSubempreiteiroAcao,
  guardarFatores, lancarHoras, retirarSubempreiteiroAcao,
} from "@/app/(app)/acoes-obras";
import { CAMPOS_HORAS, ESTADOS_OBRA, TIPOS_REGISTO, diaSemana } from "@/lib/obras";
import { semReiniciar } from "@/lib/formulario";

type Opcao = { id: string; nome: string };

function Msg({ e }: { e: Resultado }) {
  return (
    <>
      {e.erro && <p className="text-sm text-negative">{e.erro}</p>}
      {e.ok && <p className="text-sm text-positive">{e.ok}</p>}
    </>
  );
}

const hoje = () => new Date().toISOString().slice(0, 10);

function Campo({ nome, rotulo, valor, ...props }: { nome: string; rotulo: string; valor?: unknown } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="rotulo" htmlFor={`f-${nome}`}>{rotulo}</label>
      <input id={`f-${nome}`} name={nome} defaultValue={valor == null ? "" : String(valor)} className="campo" {...props} />
    </div>
  );
}

function Escolha({ nome, rotulo, valor, opcoes, vazio = "—", required }: {
  nome: string; rotulo: string; valor?: string | null; opcoes: Opcao[]; vazio?: string; required?: boolean;
}) {
  return (
    <div>
      <label className="rotulo" htmlFor={`f-${nome}`}>{rotulo}</label>
      <select id={`f-${nome}`} name={nome} defaultValue={valor ?? ""} required={required} className="campo">
        <option value="">{vazio}</option>
        {opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
      </select>
    </div>
  );
}

// ---------- Obra ----------

export type ObraForm = Partial<{
  id: string; codigo: string; nome: string; estado: string; cliente_id: string | null; dono_obra_id: string | null;
  morada: string | null; localidade: string | null; diretor_obra_id: string | null; encarregado_id: string | null;
  data_adjudicacao: string | null; data_inicio: string | null; data_fim_prevista: string | null; data_fecho: string | null;
  valor_adjudicado: number | null; margem_prevista_pct: number | null; pasta_sharepoint: string | null; notas: string | null;
}>;

export function FormObra({ o = {}, clientes, donos, colaboradores }: {
  o?: ObraForm; clientes: Opcao[]; donos: Opcao[]; colaboradores: Opcao[];
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarObra, {});
  const ano = new Date().getFullYear();
  const lim = { min: `${ano - 10}-01-01`, max: `${ano + 5}-12-31` };
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-3">
      {o.id && <input type="hidden" name="id" value={o.id} />}
      <Campo nome="codigo" rotulo="Código *" valor={o.codigo} required placeholder="IE117" />
      <div className="sm:col-span-2"><Campo nome="nome" rotulo="Nome da obra *" valor={o.nome} required /></div>
      <Escolha nome="cliente_id" rotulo="Cliente *" valor={o.cliente_id} opcoes={clientes} vazio="Escolha…" required />
      <Escolha nome="dono_obra_id" rotulo="Dono de obra" valor={o.dono_obra_id} opcoes={donos} vazio="O mesmo que o cliente" />
      <div>
        <label className="rotulo" htmlFor="f-estado">Estado</label>
        <select id="f-estado" name="estado" defaultValue={o.estado ?? "em_curso"} className="campo">
          {Object.entries(ESTADOS_OBRA).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2"><Campo nome="morada" rotulo="Morada" valor={o.morada} /></div>
      <Campo nome="localidade" rotulo="Localidade *" valor={o.localidade} required />
      <Escolha nome="diretor_obra_id" rotulo="Diretor de obra *" valor={o.diretor_obra_id} opcoes={colaboradores} vazio="Escolha…" required />
      <Escolha nome="encarregado_id" rotulo="Encarregado" valor={o.encarregado_id} opcoes={colaboradores} />
      <Campo nome="pasta_sharepoint" rotulo="Pasta da obra (SharePoint)" valor={o.pasta_sharepoint} type="url" placeholder="https://…" />
      <Campo nome="data_adjudicacao" rotulo="Adjudicação" valor={o.data_adjudicacao} type="date" {...lim} />
      <Campo nome="data_inicio" rotulo="Início" valor={o.data_inicio} type="date" {...lim} />
      <Campo nome="data_fim_prevista" rotulo="Fim previsto" valor={o.data_fim_prevista} type="date" {...lim} />
      <Campo nome="valor_adjudicado" rotulo="Valor adjudicado (€)" valor={o.valor_adjudicado} inputMode="decimal" />
      <Campo nome="margem_prevista_pct" rotulo="Margem prevista (%)" valor={o.margem_prevista_pct} inputMode="decimal" />
      <Campo nome="data_fecho" rotulo="Data de fecho" valor={o.data_fecho} type="date" {...lim} />
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="f-notas">Notas</label>
        <textarea id="f-notas" name="notas" defaultValue={o.notas ?? ""} rows={2} className="campo" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-3">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : o.id ? "Guardar" : "Criar obra"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

export function FormSubempreiteiro({ obraId, empresas }: { obraId: string; empresas: Opcao[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(juntarSubempreiteiroAcao, {});
  return (
    <form action={acao} className="grid gap-3 sm:grid-cols-4">
      <input type="hidden" name="obra_id" value={obraId} />
      <Escolha nome="empresa_id" rotulo="Subempreiteiro" opcoes={empresas} vazio="Escolha…" required />
      <Campo nome="trabalhos" rotulo="Trabalhos" placeholder="Ex.: AVAC" />
      <Campo nome="valor_contratado" rotulo="Valor contratado (€)" inputMode="decimal" />
      <div className="flex items-end gap-3"><button className="btn-sec" disabled={pendente}>Juntar</button></div>
      <div className="sm:col-span-4"><Msg e={estado} /></div>
    </form>
  );
}

export function BotaoRetirarSub({ obraId, empresaId }: { obraId: string; empresaId: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(retirarSubempreiteiroAcao, {});
  return (
    <form action={acao} className="inline">
      <input type="hidden" name="obra_id" value={obraId} />
      <input type="hidden" name="empresa_id" value={empresaId} />
      <button className="text-xs text-negative hover:underline" disabled={pendente}>Retirar</button>
      {estado.erro && <span className="ml-2 text-xs text-negative">{estado.erro}</span>}
    </form>
  );
}

// ---------- Empresa ----------

export type EmpresaForm = Partial<{
  id: string; nome: string; nif: string | null; morada: string | null; codigo_postal: string | null; localidade: string | null;
  email: string | null; telefone: string | null; contacto: string | null; e_cliente: boolean; e_dono_obra: boolean;
  e_subempreiteiro: boolean; alvara: string | null; custo_hora: number | null; ativa: boolean; notas: string | null;
}>;

export function FormEmpresa({ e = {} }: { e?: EmpresaForm }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarEmpresa, {});
  const [sub, setSub] = useState(Boolean(e.e_subempreiteiro));
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-3">
      {e.id && <input type="hidden" name="id" value={e.id} />}
      <div className="sm:col-span-2"><Campo nome="nome" rotulo="Nome *" valor={e.nome} required /></div>
      <Campo nome="nif" rotulo={sub ? "NIF *" : "NIF"} valor={e.nif} inputMode="numeric" maxLength={11} required={sub} />
      <fieldset className="flex flex-wrap gap-4 text-sm sm:col-span-3">
        <legend className="rotulo">Tipo *</legend>
        <label className="flex items-center gap-2"><input type="checkbox" name="e_cliente" defaultChecked={e.e_cliente} /> Cliente</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="e_dono_obra" defaultChecked={e.e_dono_obra} /> Dono de obra</label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="e_subempreiteiro" defaultChecked={e.e_subempreiteiro} onChange={(x) => setSub(x.target.checked)} /> Subempreiteiro
        </label>
      </fieldset>
      <div className="sm:col-span-2"><Campo nome="morada" rotulo="Morada" valor={e.morada} /></div>
      <div className="grid grid-cols-2 gap-3">
        <Campo nome="codigo_postal" rotulo="Código postal" valor={e.codigo_postal} placeholder="0000-000" />
        <Campo nome="localidade" rotulo="Localidade" valor={e.localidade} />
      </div>
      <Campo nome="email" rotulo="Email" valor={e.email} type="email" />
      <Campo nome="telefone" rotulo="Telefone" valor={e.telefone} />
      <Campo nome="contacto" rotulo="Pessoa de contacto" valor={e.contacto} />
      {sub && (
        <>
          <Campo nome="alvara" rotulo="N.º alvará / certificado" valor={e.alvara} />
          <Campo nome="custo_hora" rotulo="Valor/hora por omissão (€)" valor={e.custo_hora} inputMode="decimal" />
        </>
      )}
      <div>
        <label className="rotulo" htmlFor="f-ativa">Ativa</label>
        <select id="f-ativa" name="ativa" defaultValue={e.ativa === false ? "nao" : "sim"} className="campo">
          <option value="sim">Sim</option><option value="nao">Não</option>
        </select>
      </div>
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="f-notas-e">Notas</label>
        <textarea id="f-notas-e" name="notas" defaultValue={e.notas ?? ""} rows={2} className="campo" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-3">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : e.id ? "Guardar" : "Criar empresa"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

export function FormTrabalhador({ empresaId }: { empresaId: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarTrabalhador, {});
  return (
    <form action={acao} className="grid gap-3 sm:grid-cols-5">
      <input type="hidden" name="empresa_id" value={empresaId} />
      <div className="sm:col-span-2"><Campo nome="nome" rotulo="Nome *" required /></div>
      <Campo nome="nif" rotulo="NIF" inputMode="numeric" />
      <Campo nome="categoria" rotulo="Categoria" placeholder="Ex.: Oficial" />
      <Campo nome="custo_hora" rotulo="Valor/hora (€)" inputMode="decimal" placeholder="o da empresa" />
      <div className="flex items-center gap-3 sm:col-span-5">
        <button className="btn-sec" disabled={pendente}>{pendente ? "A guardar…" : "Adicionar trabalhador"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

// ---------- Documentos ----------

type TipoDoc = { codigo: string; nome: string; aplica_a: string; tem_validade: boolean };
export type Dono = { entidade: "obra" | "empresa" | "colaborador" | "trabalhador"; id: string; nome: string };

/** Juntar um documento. `donos` = a quem pode pertencer (ex.: a empresa e os seus trabalhadores). */
export function FormDocumento({ tipos, donos }: { tipos: TipoDoc[]; donos: Dono[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarDocumento, {});
  const [dono, setDono] = useState(donos.length === 1 ? `${donos[0].entidade}:${donos[0].id}` : "");
  const [tipo, setTipo] = useState("");
  const ent = dono.split(":")[0];
  const aplica = ent === "colaborador" || ent === "trabalhador" ? "pessoa" : ent;
  const possiveis = tipos.filter((t) => t.aplica_a === aplica);
  const t = possiveis.find((x) => x.codigo === tipo);
  return (
    <form action={(fd) => { fd.set("entidade", ent); fd.set("entidade_id", dono.split(":")[1] ?? ""); acao(fd); }} className="grid gap-3 sm:grid-cols-3">
      {donos.length > 1 && (
        <div>
          <label className="rotulo" htmlFor="d-dono">De quem *</label>
          <select id="d-dono" value={dono} onChange={(e) => { setDono(e.target.value); setTipo(""); }} required className="campo">
            <option value="">Escolha…</option>
            {donos.map((d) => <option key={`${d.entidade}:${d.id}`} value={`${d.entidade}:${d.id}`}>{d.nome}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="rotulo" htmlFor="d-tipo">Tipo de documento *</label>
        <select id="d-tipo" name="tipo_codigo" value={tipo} onChange={(e) => setTipo(e.target.value)} required className="campo" disabled={!dono}>
          <option value="">Escolha…</option>
          {possiveis.map((x) => <option key={x.codigo} value={x.codigo}>{x.nome}</option>)}
        </select>
      </div>
      <Campo nome="descricao" rotulo="Descrição" placeholder="Ex.: apólice n.º …" />
      <Campo nome="data_emissao" rotulo="Emissão" type="date" />
      <Campo nome="data_validade" rotulo={t?.tem_validade ? "Válido até *" : "Válido até"} type="date" required={Boolean(t?.tem_validade)} />
      <Campo nome="link" rotulo="Link do ficheiro (SharePoint)" type="url" placeholder="https://…" />
      <Campo nome="nome_ficheiro" rotulo="Nome do ficheiro" placeholder="Ex.: Seguro AT 2027.pdf" />
      <div className="flex items-center gap-3 sm:col-span-3">
        <button className="btn-sec" disabled={pendente || !dono}>{pendente ? "A guardar…" : "Registar documento"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

export function BotaoApagarDocumento({ id }: { id: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(apagarDocumentoAcao, {});
  return (
    <form action={acao} className="inline">
      <input type="hidden" name="id" value={id} />
      <button className="text-xs text-negative hover:underline" disabled={pendente}>Apagar</button>
      {estado.erro && <span className="ml-2 text-xs text-negative">{estado.erro}</span>}
    </form>
  );
}

// ---------- Horas ----------

export function FormHoras({ pessoas, obras, obraPadrao }: {
  pessoas: { valor: string; nome: string; grupo: string }[]; obras: { id: string; codigo: string; nome: string }[]; obraPadrao?: string;
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(lancarHoras, {});
  const [data, setData] = useState(hoje());
  const [tipo, setTipo] = useState("obra");
  const dia = diaSemana(data);
  const grupo = dia === 6 ? "Sábado" : dia === 0 ? "Domingo" : "Dia útil";
  const campos = CAMPOS_HORAS.filter((c) => c.dia === grupo);
  const grupos = [...new Set(pessoas.map((p) => p.grupo))];
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-4">
      <div>
        <label className="rotulo" htmlFor="h-data">Data *</label>
        <input id="h-data" name="data" type="date" value={data} max={hoje()} onChange={(e) => setData(e.target.value)} required className="campo" />
        <p className="mt-1 text-xs text-muted">{grupo}</p>
      </div>
      <div>
        <label className="rotulo" htmlFor="h-pessoa">Pessoa *</label>
        <select id="h-pessoa" name="pessoa" required defaultValue="" className="campo">
          <option value="" disabled>Escolha…</option>
          {grupos.map((g) => (
            <optgroup key={g} label={g}>
              {pessoas.filter((p) => p.grupo === g).map((p) => <option key={p.valor} value={p.valor}>{p.nome}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="h-tipo">Tipo</label>
        <select id="h-tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className="campo">
          {Object.entries(TIPOS_REGISTO).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
      </div>
      {tipo === "obra" ? (
        <div>
          <label className="rotulo" htmlFor="h-obra">Obra *</label>
          <select id="h-obra" name="obra_id" required defaultValue={obraPadrao ?? ""} className="campo">
            <option value="" disabled>Escolha…</option>
            {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
          </select>
        </div>
      ) : <div />}
      {tipo === "obra" && (
        <div className="grid grid-cols-3 gap-3 sm:col-span-3">
          {campos.map((c) => (
            <div key={c.campo}>
              <label className="rotulo" htmlFor={`h-${c.campo}`}>{c.tipo}</label>
              <input id={`h-${c.campo}`} name={c.campo} inputMode="decimal" placeholder="0" defaultValue={c.tipo === "Normais" && grupo === "Dia útil" ? "8" : ""} className="campo" />
            </div>
          ))}
        </div>
      )}
      {tipo === "obra" && (
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="estadia" /> Estadia</label>
      )}
      <div className="sm:col-span-4">
        <label className="rotulo" htmlFor="h-obs">Observações</label>
        <input id="h-obs" name="obs" className="campo" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-4">
        <button className="btn w-full sm:w-auto" disabled={pendente}>{pendente ? "A guardar…" : "Registar horas"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

export function BotaoApagarHoras({ id }: { id: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(apagarHoras, {});
  return (
    <form action={acao} className="inline">
      <input type="hidden" name="id" value={id} />
      <button className="text-xs text-negative hover:underline" disabled={pendente} aria-label="Apagar registo">Apagar</button>
      {estado.erro && <span className="ml-2 text-xs text-negative">{estado.erro}</span>}
    </form>
  );
}

// ---------- Acréscimos das horas ----------

export function FormFatores({ fatores }: { fatores: Record<string, number> }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarFatores, {});
  const dias = ["Dia útil", "Sábado", "Domingo"] as const;
  return (
    <form onSubmit={semReiniciar(acao)} className="space-y-3">
      <table className="tabela max-w-xl">
        <thead><tr><th /><th>Normais</th><th>Extra</th><th>Noturnas</th></tr></thead>
        <tbody>
          {dias.map((d) => (
            <tr key={d}>
              <td className="font-medium">{d}</td>
              {CAMPOS_HORAS.filter((c) => c.dia === d).map((c) => (
                <td key={c.campo}>
                  <input name={c.campo} inputMode="decimal" defaultValue={String(fatores[c.campo]).replace(".", ",")}
                         aria-label={`${d}, ${c.tipo}`} className="campo w-24 tabular-nums" required />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center gap-3">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Guardar"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}
