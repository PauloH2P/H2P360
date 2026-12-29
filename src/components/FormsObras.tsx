"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import { guardarColaborador, type Resultado } from "@/app/(app)/acoes";
import {
  apagarDocumentoAcao, apagarHoras, atribuirTrabalhadorAcao, guardarDocumento, guardarEmpresa, guardarObra, guardarTipoDocumento,
  juntarSubempreiteiroAcao, guardarFatores, lancarFolhaObra, lancarHoras, mudarDocumentoAtivo, retirarSubempreiteiroAcao, retirarTrabalhadorAcao,
} from "@/app/(app)/acoes-obras";
import { CAMPOS_HORAS, ESTADOS_OBRA, TIPOS_REGISTO, diaSemana, type Horas } from "@/lib/obras";
import { semReiniciar } from "@/lib/formulario";
import { BotaoNif } from "@/components/BotaoNif";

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
  morada: string | null; localidade: string | null; codigo_postal: string | null; diretor_obra_id: string | null; encarregado_id: string | null;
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
      <div className="sm:col-span-3"><Campo nome="morada" rotulo="Morada" valor={o.morada} /></div>
      <Campo nome="codigo_postal" rotulo="Código postal" valor={o.codigo_postal} placeholder="0000-000" />
      <Campo nome="localidade" rotulo="Localidade *" valor={o.localidade} required />
      <Escolha nome="diretor_obra_id" rotulo="Diretor de obra *" valor={o.diretor_obra_id} opcoes={colaboradores} vazio="Escolha…" required />
      <Escolha nome="encarregado_id" rotulo="Encarregado" valor={o.encarregado_id} opcoes={colaboradores} />
      <Campo nome="pasta_sharepoint" rotulo="Pasta da obra (SharePoint)" valor={o.pasta_sharepoint} placeholder="Automática; preencha só se estiver noutro local" maxLength={2000} />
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

/** Atribuir uma empresa a uma obra. */
export function FormEmpresaObra({ empresaId, obras, verValor }: { empresaId: string; obras: Opcao[]; verValor: boolean }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(juntarSubempreiteiroAcao, {});
  return (
    <form action={acao} className="grid gap-3 sm:grid-cols-4">
      <input type="hidden" name="empresa_id" value={empresaId} />
      <Escolha nome="obra_id" rotulo="Obra *" opcoes={obras} vazio="Escolha…" required />
      <Campo nome="trabalhos" rotulo="Trabalhos" placeholder="Ex.: AVAC" />
      {verValor && <Campo nome="valor_contratado" rotulo="Valor contratado (€)" inputMode="decimal" />}
      <div className="flex items-end gap-3"><button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Atribuir empresa à obra"}</button></div>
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

// ---------- Trabalhadores na obra ----------

/** Atribuir um trabalhador a uma obra: a obra já escolhida (`obraId`) ou a escolher (`obras`). */
export function FormObraTrabalhador({ obraId, obras, pessoas }: { obraId?: string; obras?: Opcao[]; pessoas: Opcao[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(atribuirTrabalhadorAcao, {});
  const id = `ot-${obraId ?? "nova"}`;
  return (
    <form action={acao} className="flex flex-wrap items-end gap-3">
      {obraId ? <input type="hidden" name="obra_id" value={obraId} /> : <div className="w-full sm:w-64"><Escolha nome="obra_id" rotulo="Obra *" opcoes={obras ?? []} vazio="Escolha…" required /></div>}
      <div className="w-full sm:w-64">
        <label className="rotulo" htmlFor={id}>Trabalhador *</label>
        <select id={id} name="colaborador_id" required defaultValue="" className="campo">
          <option value="" disabled>Escolha…</option>
          {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      </div>
      <div className="w-full sm:w-52">
        <label className="rotulo" htmlFor={`${id}-funcao`}>Função na obra</label>
        <input id={`${id}-funcao`} name="funcao" className="campo" placeholder="Ex.: chefe de equipa" />
      </div>
      <button className={obraId ? "btn-sec" : "btn"} disabled={pendente}>{pendente ? "A guardar…" : "Atribuir trabalhador"}</button>
      <Msg e={estado} />
    </form>
  );
}

export function BotaoRetirarTrabalhador({ obraId, colaboradorId }: { obraId: string; colaboradorId: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(retirarTrabalhadorAcao, {});
  return (
    <form action={acao} className="inline">
      <input type="hidden" name="obra_id" value={obraId} />
      <input type="hidden" name="colaborador_id" value={colaboradorId} />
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
      <div>
        <Campo nome="nif" rotulo={sub ? "NIF *" : "NIF"} valor={e.nif} inputMode="numeric" maxLength={11} required={sub} />
        <BotaoNif />
      </div>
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

/** Novo trabalhador de um subempreiteiro (fica na lista única de trabalhadores, sem acesso à app até ter email e conta). */
export function FormTrabalhador({ empresaId }: { empresaId: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarColaborador, {});
  return (
    <form action={acao} className="grid gap-3 sm:grid-cols-5">
      <input type="hidden" name="empresa_id" value={empresaId} />
      <div className="sm:col-span-2"><Campo nome="nome" rotulo="Nome *" required /></div>
      <Campo nome="nif" rotulo="NIF *" inputMode="numeric" required />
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
export type Dono = { entidade: "obra" | "subempreiteiro" | "trabalhador"; id: string; nome: string };

/** Juntar um documento. `donos` = a quem pode pertencer (ex.: a empresa e os seus trabalhadores). */
export function FormDocumento({ tipos, donos }: { tipos: TipoDoc[]; donos: Dono[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarDocumento, {});
  const [dono, setDono] = useState(donos.length === 1 ? `${donos[0].entidade}:${donos[0].id}` : "");
  const [tipo, setTipo] = useState("");
  const ent = dono.split(":")[0];
  const possiveis = tipos.filter((t) => t.aplica_a === ent);
  const t = possiveis.find((x) => x.codigo === tipo);
  return (
    <form action={(fd) => { fd.set("entidade", ent); fd.set("entidade_id", dono.split(":")[1] ?? ""); acao(fd); }} className="grid gap-3 sm:grid-cols-3">
      {donos.length > 1 && (
        <div>
          <label className="rotulo" htmlFor="d-dono">De quem *</label>
          <select id="d-dono" value={dono} onChange={(e) => { setDono(e.target.value); setTipo(""); }} required className="campo">
            <option value="">Escolha…</option>
            {(["obra", "subempreiteiro", "trabalhador"] as const).map((g) => {
              const l = donos.filter((d) => d.entidade === g);
              return l.length > 0 && (
                <optgroup key={g} label={{ obra: "Obras", subempreiteiro: "Subempreiteiros", trabalhador: "Trabalhadores" }[g]}>
                  {l.map((d) => <option key={d.id} value={`${g}:${d.id}`}>{d.nome}</option>)}
                </optgroup>
              );
            })}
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
      <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="substituir" defaultChecked /> Se já houver um deste tipo, o antigo passa a Inativo</label>
      <div className="flex items-center gap-3 sm:col-span-3">
        <button className="btn-sec" disabled={pendente || !dono}>{pendente ? "A guardar…" : "Registar documento"}</button>
        <Msg e={estado} />
      </div>
    </form>
  );
}

/** Caixa "Ativo" de cada registo da lista. */
export function CaixaDocumentoAtivo({ id, ativo, nome }: { id: string; ativo: boolean; nome: string }) {
  const [pendente, iniciar] = useTransition();
  const [valor, mudarValor] = useOptimistic(ativo);
  const [erro, setErro] = useState("");
  return (
    <>
      <input type="checkbox" aria-label={`Ativo: ${nome}`} checked={valor} disabled={pendente} onChange={(e) => {
        const novo = e.target.checked;
        iniciar(async () => { mudarValor(novo); setErro((await mudarDocumentoAtivo(id, novo)).erro ?? ""); });
      }} />
      {erro && <span className="ml-2 text-xs text-negative">{erro}</span>}
    </>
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

/** `registos`: os que já existem na data e pessoa por omissão; ao escolher a mesma obra (ou ausência) o formulário abre com eles para alterar. */
export function FormHoras({ pessoas, obras, obraPadrao, dataPadrao, pessoaPadrao, registos = [] }: {
  pessoas: { valor: string; nome: string; grupo: string; obras?: string[] }[]; obras: { id: string; codigo: string; nome: string }[];
  obraPadrao?: string; dataPadrao?: string; pessoaPadrao?: string; registos?: (Horas & { id: string; tipo: string; obra_id: string | null; estadia: boolean; obs: string | null })[];
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(lancarHoras, {});
  const [data, setData] = useState(dataPadrao ?? hoje());
  const [tipo, setTipo] = useState(registos[0]?.tipo ?? "obra");
  const [obra, setObra] = useState(registos[0]?.obra_id ?? obraPadrao ?? "");
  const [pessoa, setPessoa] = useState(pessoaPadrao ?? "");
  const atual = data === dataPadrao && pessoa === pessoaPadrao ? registos.find((r) => (tipo === "obra" ? r.obra_id === obra : r.obra_id === null)) : undefined;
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
        <select id="h-pessoa" name="colaborador_id" required value={pessoa} onChange={(e) => setPessoa(e.target.value)} className="campo">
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
          <select id="h-obra" name="obra_id" required value={obra} onChange={(e) => setObra(e.target.value)} className="campo">
            <option value="" disabled>Escolha…</option>
            {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
          </select>
        </div>
      ) : <div />}
      {tipo === "obra" && (
        <div className="grid grid-cols-3 gap-3 sm:col-span-3">
          {campos.map((c) => (
            <div key={`${c.campo}-${atual?.id}`}>
              <label className="rotulo" htmlFor={`h-${c.campo}`}>{c.tipo}</label>
              <input id={`h-${c.campo}`} name={c.campo} inputMode="decimal" placeholder="0" defaultValue={atual ? String(atual[c.campo] || "").replace(".", ",") : c.tipo === "Normais" && grupo === "Dia útil" ? "8" : ""} className="campo" />
            </div>
          ))}
        </div>
      )}
      {tipo === "obra" && (
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input key={atual?.id} type="checkbox" name="estadia" defaultChecked={atual?.estadia} /> Estadia</label>
      )}
      <div className="sm:col-span-4">
        <label className="rotulo" htmlFor="h-obs">Observações</label>
        <input key={atual?.id} id="h-obs" name="obs" defaultValue={atual?.obs ?? ""} className="campo" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-4">
        <button className="btn w-full sm:w-auto" disabled={pendente}>{pendente ? "A guardar…" : atual ? "Guardar alterações" : "Registar horas"}</button>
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

// ---------- Tipos de documento ----------

export type TipoDocForm = {
  codigo: string; nome: string; aplica_a: string; tem_validade: boolean; dias_aviso: number; obrigatorio: boolean; ordem: number; ativo: boolean;
};

export function FormTipoDocumento({ t, aplica }: { t?: TipoDocForm; aplica: Record<string, string> }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarTipoDocumento, {});
  const p = t?.codigo ?? "novo";
  return (
    <form onSubmit={semReiniciar(acao)} className="grid items-end gap-2 sm:grid-cols-9">
      <input type="hidden" name="novo" value={t ? "" : "on"} />
      <div>
        <label className="rotulo" htmlFor={`${p}-codigo`}>Código</label>
        <input id={`${p}-codigo`} name="codigo" defaultValue={t?.codigo ?? ""} readOnly={Boolean(t)} required className="campo font-mono text-xs" />
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor={`${p}-nome`}>Nome</label>
        <input id={`${p}-nome`} name="nome" defaultValue={t?.nome ?? ""} required className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor={`${p}-aplica`}>De quem</label>
        <select id={`${p}-aplica`} name="aplica_a" defaultValue={t?.aplica_a ?? "trabalhador"} className="campo">
          {Object.entries(aplica).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="tem_validade" defaultChecked={t?.tem_validade ?? true} /> Validade</label>
      <div>
        <label className="rotulo" htmlFor={`${p}-dias`}>Aviso (dias)</label>
        <input id={`${p}-dias`} name="dias_aviso" inputMode="numeric" defaultValue={t?.dias_aviso ?? 30} className="campo w-20 tabular-nums" />
      </div>
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="obrigatorio" defaultChecked={t?.obrigatorio ?? false} /> Obrigatório</label>
      <div className="flex gap-2">
        <input name="ordem" type="hidden" value={t?.ordem ?? 50} />
        <select name="ativo" defaultValue={t?.ativo === false ? "nao" : "sim"} aria-label="Ativo" className="campo">
          <option value="sim">Ativo</option><option value="nao">Inativo</option>
        </select>
      </div>
      <div className="flex items-center gap-2">
        <button className={t ? "btn-sec" : "btn"} disabled={pendente}>{pendente ? "…" : t ? "Guardar" : "Criar"}</button>
      </div>
      {(estado.erro || estado.ok) && <div className="sm:col-span-9"><Msg e={estado} /></div>}
    </form>
  );
}

// ---------- Folha diária da obra ----------

export function FormFolhaObra({ obraId, data, pessoas, jaLancados }: {
  obraId: string; data: string; pessoas: { id: string; nome: string; grupo: string }[]; jaLancados: Record<string, { horas: number[]; estadia: boolean; editar: boolean }>;
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(lancarFolhaObra, {});
  const dia = diaSemana(data);
  const util = dia !== 0 && dia !== 6;
  const grupos = [...new Set(pessoas.map((p) => p.grupo))];
  const h = (v: number | undefined) => (v ? String(v).replace(".", ",") : "");
  const temHoras = Object.keys(jaLancados).length > 0;
  return (
    <form onSubmit={semReiniciar(acao)} className="space-y-3">
      <input type="hidden" name="obra_id" value={obraId} />
      <input type="hidden" name="data" value={data} />
      <div className="overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Trabalhador</th><th>Normais</th><th>Extra</th><th>Noturnas</th><th>Estadia</th></tr></thead>
          <tbody>
            {grupos.map((g) => [
              <tr key={`g-${g}`}><td colSpan={5} className="bg-surface-100 text-xs font-semibold text-muted">{g}</td></tr>,
              ...pessoas.filter((p) => p.grupo === g).map((p) => {
                const ja = jaLancados[p.id];
                return (
                  <tr key={p.id} className={ja && !ja.editar ? "text-muted" : ""}>
                    <td className="whitespace-nowrap">{p.nome}{ja && <span className="ml-2 text-xs text-muted">já lançado ({ja.horas.reduce((t, x) => t + x, 0).toLocaleString("pt-PT")} h)</span>}</td>
                    {ja && !ja.editar ? <td colSpan={4} /> : (
                      <>
                        <td><input name={`n_${p.id}`} inputMode="decimal" defaultValue={ja ? h(ja.horas[0]) : util ? "8" : ""} placeholder="0" aria-label={`${p.nome}, normais`} className="campo w-20 tabular-nums" />{ja && <input type="hidden" name={`j_${p.id}`} value="1" />}</td>
                        <td><input name={`x_${p.id}`} defaultValue={h(ja?.horas[1])} inputMode="decimal" placeholder="0" aria-label={`${p.nome}, extra`} className="campo w-20 tabular-nums" /></td>
                        <td><input name={`t_${p.id}`} defaultValue={h(ja?.horas[2])} inputMode="decimal" placeholder="0" aria-label={`${p.nome}, noturnas`} className="campo w-20 tabular-nums" /></td>
                        <td className="text-center"><input type="checkbox" name={`e_${p.id}`} defaultChecked={ja?.estadia} aria-label={`${p.nome}, estadia`} /></td>
                      </>
                    )}
                  </tr>
                );
              }),
            ])}
          </tbody>
        </table>
      </div>
      <div>
        <label className="rotulo" htmlFor="fo-obs">Observações (para todos)</label>
        <input id="fo-obs" name="obs" className="campo" />
      </div>
      <p className="text-xs text-muted">{util ? "Dia útil" : dia === 6 ? "Sábado" : "Domingo"}: as horas entram com o acréscimo desse dia. Deixe a 0 quem não trabalhou.{temHoras && " Quem já tinha horas fica com as novas; a 0, o registo é apagado."}</p>
      <div className="flex items-center gap-3">
        <button className="btn w-full sm:w-auto" disabled={pendente}>{pendente ? "A guardar…" : temHoras ? "Guardar horas da equipa" : "Registar horas da equipa"}</button>
        <Msg e={estado} />
      </div>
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
