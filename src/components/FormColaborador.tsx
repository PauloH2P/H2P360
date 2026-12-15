"use client";

import { useActionState } from "react";
import { criarAcesso, guardarColaborador, type Resultado } from "@/app/(app)/acoes";

type C = Partial<{ id: string; nome: string; email: string | null; telefone: string | null; perfil: string; ativo: boolean }>;

export function FormColaborador({ c = {} }: { c?: C }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarColaborador, {});
  return (
    <form action={acao} className="grid gap-3 sm:grid-cols-2">
      {c.id && <input type="hidden" name="id" value={c.id} />}
      <div>
        <label className="rotulo" htmlFor="nome">Nome *</label>
        <input id="nome" name="nome" required defaultValue={c.nome ?? ""} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="email">Email (para login)</label>
        <input id="email" name="email" type="email" defaultValue={c.email ?? ""} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="telefone">Telefone</label>
        <input id="telefone" name="telefone" defaultValue={c.telefone ?? ""} className="campo" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="rotulo" htmlFor="perfil">Perfil</label>
          <select id="perfil" name="perfil" defaultValue={c.perfil ?? "colaborador"} className="campo">
            <option value="colaborador">Colaborador</option>
            <option value="admin">Administrador</option>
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
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : c.id ? "Guardar" : "Adicionar"}</button>
        {estado.erro && <p className="text-sm text-red-600">{estado.erro}</p>}
        {estado.ok && <p className="text-sm text-green-700">{estado.ok}</p>}
      </div>
    </form>
  );
}

export function FormAcesso({ email }: { email: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(criarAcesso, {});
  return (
    <form action={acao} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="email" value={email} />
      <div>
        <label className="rotulo" htmlFor="password">Password inicial</label>
        <input id="password" name="password" type="text" minLength={8} required className="campo" />
      </div>
      <button className="btn" disabled={pendente}>{pendente ? "A criar…" : "Criar acesso"}</button>
      {estado.erro && <p className="w-full text-sm text-red-600">{estado.erro}</p>}
      {estado.ok && <p className="w-full text-sm text-green-700">{estado.ok}</p>}
    </form>
  );
}
