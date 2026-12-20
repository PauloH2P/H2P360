"use client";

import { useActionState } from "react";
import { guardarFerramenta, type Resultado } from "@/app/(app)/acoes";
import { ESTADOS } from "@/lib/tipos";
import { semReiniciar } from "@/lib/formulario";

type F = Partial<{
  id: string; n_inventario: string | null; marca: string | null; nome: string; categoria: string | null;
  n_serie: string | null; ref_produto: string | null; garantia: string | null; data_compra: string | null;
  notas: string | null; estado: string;
}>;

export function FormFerramenta({ f = {}, categorias }: { f?: F; categorias: string[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarFerramenta, {});
  const campo = (nome: keyof F, rotulo: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="rotulo" htmlFor={nome}>{rotulo}</label>
      <input id={nome} name={nome} defaultValue={(f[nome] as string) ?? ""} className="campo" {...props} />
    </div>
  );
  return (
    <form onSubmit={semReiniciar(acao)} className="grid gap-3 sm:grid-cols-2">
      {f.id && <input type="hidden" name="id" value={f.id} />}
      {campo("nome", "Nome / modelo *", { required: true, placeholder: "Ex.: GSB 18V-55" })}
      {campo("marca", "Marca", { placeholder: "BOSCH" })}
      <div>
        <label className="rotulo" htmlFor="categoria">Categoria</label>
        <input id="categoria" name="categoria" list="lista-categorias" defaultValue={f.categoria ?? ""} className="campo" />
        <datalist id="lista-categorias">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
      </div>
      {campo("n_inventario", "N.º inventário")}
      {campo("n_serie", "N.º série")}
      {campo("ref_produto", "Referência do produto")}
      {campo("garantia", "Garantia", { placeholder: "3 ANOS" })}
      {campo("data_compra", "Data de compra", { type: "date" })}
      <div>
        <label className="rotulo" htmlFor="estado">Estado</label>
        <select id="estado" name="estado" defaultValue={f.estado ?? "ativa"} className="campo">
          {Object.entries(ESTADOS).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="notas">Notas</label>
        <textarea id="notas" name="notas" defaultValue={f.notas ?? ""} rows={2} className="campo" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Guardar"}</button>
        {estado.erro && <p className="text-sm text-negative">{estado.erro}</p>}
        {estado.ok && <p className="text-sm text-positive">{estado.ok}</p>}
      </div>
    </form>
  );
}
