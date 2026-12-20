"use client";

import { useActionState } from "react";
import { PERFIS } from "@/lib/permissoes";
import { PAGINAS } from "@/lib/menu";
import { guardarArea, guardarItem, type Resultado } from "@/app/(app)/acoes";
import { COLUNAS_ITEM } from "@/components/menu/colunas";
import { semReiniciar } from "@/lib/formulario";


function Estado({ e }: { e: Resultado }) {
  if (e.erro) return <p className="text-sm text-negative" role="alert">{e.erro}</p>;
  if (e.ok) return <p className="text-sm text-positive" role="status">{e.ok}</p>;
  return null;
}

type Area = { codigo: string; rotulo: string; titulo: string; ordem: number; visivel: boolean };

export function FormArea({ a }: { a?: Area }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarArea, {});
  const nova = !a;
  return (
    <form {...(nova ? { action: acao } : { onSubmit: semReiniciar(acao) })} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="nova" value={nova ? "1" : "0"} />
      {nova ? (
        <div className="w-32"><label className="rotulo">Código</label><input name="codigo" required placeholder="compras" className="campo" /></div>
      ) : <input type="hidden" name="codigo" value={a.codigo} />}
      <div className="w-40"><label className="rotulo">Nome no topo</label><input name="rotulo" required defaultValue={a?.rotulo ?? ""} className="campo uppercase" /></div>
      <div className="min-w-48 flex-1"><label className="rotulo">Título</label><input name="titulo" required defaultValue={a?.titulo ?? ""} className="campo" /></div>
      <div className="w-20"><label className="rotulo">Ordem</label><input name="ordem" type="number" min={0} defaultValue={a?.ordem ?? 60} className="campo" /></div>
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="visivel" defaultChecked={a?.visivel ?? true} /> Visível</label>
      <button className={nova ? "btn" : "btn-sec"} disabled={pendente}>{nova ? "Criar área" : "Guardar"}</button>
      <div className="w-full"><Estado e={estado} /></div>
    </form>
  );
}

type Item = { id: string; area_codigo: string; rotulo: string; pagina: string | null; modulo: string; ordem: number; visivel: boolean; perfis?: string[] | null };

export function FormItem({ i, areas, areaPadrao }: { i?: Item; areas: { codigo: string; rotulo: string }[]; areaPadrao?: string }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarItem, {});
  const novo = !i;
  return (
    <form {...(novo ? { action: acao } : { onSubmit: semReiniciar(acao) })} className={`grid grid-cols-2 items-end gap-2 border-b border-line py-2 last:border-0 ${COLUNAS_ITEM}`}>
      {i && <input type="hidden" name="id" value={i.id} />}
      <div className="col-span-2 md:col-span-1"><label className="rotulo md:sr-only">Nome</label><input name="rotulo" required defaultValue={i?.rotulo ?? ""} placeholder="Novo submenu" className="campo" /></div>
      <div><label className="rotulo md:sr-only">Área</label>
        <select name="area_codigo" defaultValue={i?.area_codigo ?? areaPadrao} className="campo">
          {areas.map((a) => <option key={a.codigo} value={a.codigo}>{a.rotulo}</option>)}
        </select>
      </div>
      <div><label className="rotulo md:sr-only">Abre a página</label>
        <select name="pagina" defaultValue={i?.pagina ?? ""} className="campo">
          <option value="">Em breve</option>
          {Object.entries(PAGINAS).map(([k, p]) => <option key={k} value={k}>{p.nome}</option>)}
        </select>
      </div>
      <fieldset><legend className="rotulo md:sr-only">Quem vê</legend>
        <input type="hidden" name="modulo" value={i?.modulo ?? "utilizadores"} />
        <div className="flex flex-wrap gap-x-3 gap-y-1 pb-2 text-xs">
          {Object.entries(PERFIS).map(([k, nome]) => (
            <label key={k} className="flex items-center gap-1" title={nome}>
              <input type="checkbox" name="perfis" value={k} defaultChecked={i?.perfis ? i.perfis.includes(k) : k === "ADMIN"} />{k === "PRODUCAO" ? "PRODUÇÃO" : k}
            </label>
          ))}
        </div>
      </fieldset>
      <div><label className="rotulo md:sr-only">Ordem</label><input name="ordem" type="number" min={0} defaultValue={i?.ordem ?? 100} className="campo" /></div>
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="visivel" defaultChecked={i?.visivel ?? true} /> Visível</label>
      <button className={novo ? "btn" : "btn-sec"} disabled={pendente}>{novo ? "Acrescentar" : "Guardar"}</button>
      <div className="col-span-full"><Estado e={estado} /></div>
    </form>
  );
}
