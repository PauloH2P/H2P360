"use client";

import { useActionState } from "react";
import { PERFIS } from "@/lib/permissoes";
import { guardarColaborador, mudarEmpresaVarios, type Resultado } from "@/app/(app)/acoes";
import { semReiniciar } from "@/lib/formulario";

type C = Partial<Record<string, string | number | boolean | null>> & { id?: string; empresa_id?: string };

/** Listas fixas para evitar variações de escrita. */
const CATEGORIAS = [
  "Engenheiro", "Técnico superior", "Encarregado", "Chefe de equipa", "Oficial eletricista de 1.ª", "Oficial eletricista de 2.ª",
  "Pré-oficial eletricista", "Ajudante de eletricista", "Aprendiz", "Técnico de AVAC", "Técnico de telecomunicações",
  "Serralheiro", "Canalizador", "Pedreiro", "Servente", "Administrativo", "Motorista",
];
const ESTADOS_CIVIS = ["Solteiro(a)", "Casado(a)", "União de facto", "Divorciado(a)", "Separado(a)", "Viúvo(a)"];
const NACIONALIDADES = [
  "Portuguesa", "Brasileira", "Angolana", "Cabo-verdiana", "Guineense", "Moçambicana", "São-tomense", "Timorense",
  "Espanhola", "Francesa", "Romena", "Moldava", "Ucraniana", "Búlgara", "Nepalesa", "Indiana", "Paquistanesa",
  "Bangladeshiana", "Marroquina", "Senegalesa", "Venezuelana", "Colombiana", "Chinesa",
];

const txt = (v: unknown) => (v == null ? "" : String(v));

function Campo({ nome, rotulo, c, tipo = "text", lista, ...props }: {
  nome: string; rotulo: string; c: C; tipo?: string; lista?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="rotulo" htmlFor={`fc-${nome}`}>{rotulo}</label>
      <input id={`fc-${nome}`} name={nome} type={tipo} list={lista} defaultValue={txt(c[nome])} className="campo" {...props} />
    </div>
  );
}

function Caixa({ nome, rotulo, c }: { nome: string; rotulo: string; c: C }) {
  return <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={nome} defaultChecked={c[nome] === true} /> {rotulo}</label>;
}

function Seccao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-3 border-t border-line pt-3 sm:col-span-4 sm:grid-cols-4">
      <legend className="pr-2 text-sm font-semibold">{titulo}</legend>
      {children}
    </fieldset>
  );
}

/**
 * Ficha do trabalhador (criar e editar). gerir = pode mudar perfil, email de login e IBAN;
 * sem isso, só os dados do trabalhador. O trabalhador fica inativo quando a data de saída chega.
 */
export function FormColaborador({ c = {}, empresas, gerir = true }: {
  c?: C; empresas: { id: string; nome: string; e_propria: boolean }[]; gerir?: boolean;
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarColaborador, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-4">
      {c.id && <input type="hidden" name="id" value={c.id} />}
      <datalist id="lista-categorias">{CATEGORIAS.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="lista-nacionalidades">{NACIONALIDADES.map((x) => <option key={x} value={x} />)}</datalist>

      <div className="sm:col-span-2"><Campo nome="nome" rotulo="Nome *" c={c} required /></div>
      <div>
        <label className="rotulo" htmlFor="fc-empresa_id">Empresa *</label>
        <select id="fc-empresa_id" name="empresa_id" required defaultValue={c.empresa_id ?? empresas.find((e) => e.e_propria)?.id ?? ""} className="campo">
          {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}{e.e_propria ? "" : " (subempreiteiro)"}</option>)}
        </select>
      </div>
      <Campo nome="num_mecanografico" rotulo="N.º mecanográfico" c={c} />

      <Seccao titulo="Identificação">
        <Campo nome="nif" rotulo={c.id ? "N.º contribuinte (NIF)" : "N.º contribuinte (NIF) *"} c={c} inputMode="numeric" required={!c.id} />
        <Campo nome="niss" rotulo="N.º Segurança Social" c={c} inputMode="numeric" />
        <Campo nome="num_utente" rotulo="N.º utente" c={c} inputMode="numeric" />
        <Campo nome="data_nascimento" rotulo="Data de nascimento" c={c} tipo="date" />
        <Campo nome="nacionalidade" rotulo="Nacionalidade" c={c} lista="lista-nacionalidades" />
        <div>
          <label className="rotulo" htmlFor="fc-estado_civil">Estado civil</label>
          <select id="fc-estado_civil" name="estado_civil" defaultValue={txt(c.estado_civil)} className="campo">
            <option value="">—</option>
            {ESTADOS_CIVIS.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </div>
      </Seccao>

      <Seccao titulo="Documentos de identificação">
        <Campo nome="cc_numero" rotulo="Cartão de cidadão" c={c} />
        <Campo nome="cc_validade" rotulo="Expira a" c={c} tipo="date" />
        <Campo nome="passaporte_numero" rotulo="Passaporte" c={c} />
        <Campo nome="passaporte_validade" rotulo="Expira a" c={c} tipo="date" />
        <Campo nome="tr_numero" rotulo="Título de residência" c={c} />
        <Campo nome="tr_validade" rotulo="Expira a" c={c} tipo="date" />
        <p className="text-xs text-muted sm:col-span-2 sm:self-end">As validades entram nos alertas de documentos a expirar.</p>
      </Seccao>

      <Seccao titulo="Morada e contactos">
        <div className="sm:col-span-2"><Campo nome="morada" rotulo="Morada" c={c} /></div>
        <Campo nome="codigo_postal" rotulo="Código postal" c={c} placeholder="0000-000" />
        <Campo nome="localidade" rotulo="Localidade" c={c} />
        <Campo nome="telefone" rotulo="Contacto (telemóvel)" c={c} inputMode="tel" />
        <Campo nome="email_pessoal" rotulo="Email pessoal" c={c} tipo="email" />
        <Campo nome="contacto_empresa" rotulo="Contacto da empresa" c={c} inputMode="tel" />
        <Campo nome="email_empresa" rotulo="Email da empresa" c={c} tipo="email" />
        <Campo nome="contacto_emergencia" rotulo="Contacto de emergência" c={c} />
        <Campo nome="parentesco" rotulo="Parentesco" c={c} />
      </Seccao>

      <Seccao titulo="Profissional">
        <Campo nome="categoria" rotulo="Categoria profissional" c={c} lista="lista-categorias" />
        <Campo nome="funcao" rotulo="Função" c={c} />
        <Campo nome="cargo" rotulo="Cargo" c={c} />
        <Campo nome="custo_hora" rotulo="Custo/hora (€)" c={c} inputMode="decimal" />
        <Campo nome="data_admissao" rotulo="Data de admissão" c={c} tipo="date" />
        <Campo nome="data_saida" rotulo="Data de saída" c={c} tipo="date" />
        <p className="text-xs text-muted sm:col-span-2 sm:self-end">Com data de saída preenchida (e já passada), o trabalhador fica inativo.</p>
        {gerir && <div className="sm:col-span-2"><Campo nome="iban" rotulo="IBAN (acesso restrito)" c={c} placeholder="PT50 …" autoComplete="off" /></div>}
      </Seccao>

      <Seccao titulo="Habilitações">
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
          <Caixa nome="hab_9ano" rotulo="9.º ano" c={c} />
          <Caixa nome="hab_12ano" rotulo="12.º ano" c={c} />
          <Caixa nome="hab_ens_superior" rotulo="Ensino superior" c={c} />
        </div>
        <div className="sm:col-span-2"><Campo nome="curso" rotulo="Curso" c={c} /></div>
      </Seccao>

      <Seccao titulo="Acesso à app">
        <div className="sm:col-span-2">
          <Campo nome="email" rotulo="Email (para login)" c={c} tipo="email" readOnly={!gerir} />
        </div>
        <div>
          <label className="rotulo" htmlFor="fc-perfil">Perfil</label>
          <select id="fc-perfil" name="perfil" defaultValue={txt(c.perfil) || "COLABORADOR"} disabled={!gerir} className="campo">
            {Object.entries(PERFIS).map(([codigo, nome]) => <option key={codigo} value={codigo}>{nome}</option>)}
          </select>
        </div>
      </Seccao>

      <div className="sm:col-span-4">
        <label className="rotulo" htmlFor="fc-notas">Observações</label>
        <textarea id="fc-notas" name="notas" rows={3} defaultValue={txt(c.notas)} className="campo" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-4">
        <button className="btn" disabled={pendente}>{pendente ? "A gravar…" : c.id ? "Gravar" : "Criar trabalhador"}</button>
        {estado.erro && <p className="text-sm text-negative">{estado.erro}</p>}
        {estado.ok && <p className="text-sm text-positive">{estado.ok}</p>}
      </div>
    </form>
  );
}

/** Barra para mudar de empresa os trabalhadores marcados na lista (as caixas usam form="mudar-empresa"). */
export function FormMudarEmpresa({ empresas }: { empresas: { id: string; nome: string; e_propria: boolean }[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(mudarEmpresaVarios, {});
  return (
    <form id="mudar-empresa" action={acao} className="flex flex-wrap items-end gap-2">
      <div>
        <label className="rotulo" htmlFor="me-empresa">Passar os marcados para</label>
        <select id="me-empresa" name="empresa_id" required defaultValue="" className="campo">
          <option value="" disabled>Escolha a empresa…</option>
          {empresas.map((e) => <option key={e.id} value={e.id}>{e.e_propria ? `${e.nome} (H2P)` : e.nome}</option>)}
        </select>
      </div>
      <button className="btn-sec" disabled={pendente}>{pendente ? "A mudar…" : "Mudar empresa"}</button>
      {estado.erro && <p className="text-sm text-negative">{estado.erro}</p>}
      {estado.ok && <p className="text-sm text-positive">{estado.ok}</p>}
    </form>
  );
}
