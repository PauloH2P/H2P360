"use client";

import { useActionState } from "react";
import { PERFIS } from "@/lib/permissoes";
import { guardarColaborador, mudarEmpresaVarios, type Resultado } from "@/app/(app)/acoes";
import { semReiniciar } from "@/lib/formulario";

type C = Partial<{ id: string; nome: string; email: string | null; telefone: string | null; perfil: string; ativo: boolean;
  custo_hora: number | null; categoria: string | null; empresa_id: string; nif: string | null; notas: string | null }>;

/** gerir = pode mudar perfil e email (login). Sem isso, só os dados do trabalhador. */
export function FormColaborador({ c = {}, empresas, gerir = true }: {
  c?: C; empresas: { id: string; nome: string; e_propria: boolean }[]; gerir?: boolean;
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarColaborador, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-2">
      {c.id && <input type="hidden" name="id" value={c.id} />}
      <div>
        <label className="rotulo" htmlFor="nome">Nome *</label>
        <input id="nome" name="nome" required defaultValue={c.nome ?? ""} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="empresa_id">Empresa *</label>
        <select id="empresa_id" name="empresa_id" required defaultValue={c.empresa_id ?? empresas.find((e) => e.e_propria)?.id ?? ""} className="campo">
          {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}{e.e_propria ? "" : " (subempreiteiro)"}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="email">Email (para login)</label>
        <input id="email" name="email" type="email" defaultValue={c.email ?? ""} readOnly={!gerir} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="telefone">Telefone</label>
        <input id="telefone" name="telefone" defaultValue={c.telefone ?? ""} className="campo" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="rotulo" htmlFor="perfil">Perfil</label>
          <select id="perfil" name="perfil" defaultValue={c.perfil ?? "COLABORADOR"} disabled={!gerir} className="campo">
            {Object.entries(PERFIS).map(([codigo, nome]) => <option key={codigo} value={codigo}>{nome}</option>)}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="ativo">Ativo</label>
          <select id="ativo" name="ativo" defaultValue={c.ativo === false ? "nao" : "sim"} className="campo">
            <option value="sim">Sim</option>
            <option value="nao">Não</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="rotulo" htmlFor="categoria">Categoria</label>
          <input id="categoria" name="categoria" defaultValue={c.categoria ?? ""} placeholder="Ex.: Oficial eletricista" className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="custo_hora">Custo/hora (€)</label>
          <input id="custo_hora" name="custo_hora" inputMode="decimal" defaultValue={c.custo_hora ?? ""} className="campo" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="rotulo" htmlFor="nif">NIF</label>
          <input id="nif" name="nif" inputMode="numeric" defaultValue={c.nif ?? ""} className="campo" />
        </div>
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="notas">Notas</label>
        <textarea id="notas" name="notas" rows={2} defaultValue={c.notas ?? ""} className="campo" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : c.id ? "Guardar" : "Adicionar"}</button>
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
