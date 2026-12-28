"use client";

import { useState } from "react";
import { palavras } from "@/lib/qas";

type Pessoa = { id: string; nome: string; empresa_id: string; empresa: string };

/** Caixas para escolher vários trabalhadores, agrupados por empresa e com pesquisa. O formulário recebe os escolhidos em "ids". */
export function EscolherTrabalhadores({ pessoas, inicial = [] }: { pessoas: Pessoa[]; inicial?: string[] }) {
  const [escolhidos, setEscolhidos] = useState(() => new Set(inicial));
  const [texto, setTexto] = useState("");
  const procura = palavras(texto);
  const visivel = (p: Pessoa) => { const t = palavras(`${p.nome} ${p.empresa}`).join(" "); return procura.every((w) => t.includes(w)); };
  const mudar = (ids: string[], por: boolean) => setEscolhidos((a) => { const n = new Set(a); for (const i of ids) { if (por) n.add(i); else n.delete(i); } return n; });
  const empresas = [...new Map(pessoas.map((p) => [p.empresa_id, p.empresa]))];
  return (
    <fieldset className="col-span-full space-y-2">
      <legend className="rotulo">Trabalhadores * <span className="font-normal text-muted">({escolhidos.size} {escolhidos.size === 1 ? "escolhido" : "escolhidos"})</span></legend>
      {[...escolhidos].map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
      {/* Enter na pesquisa não envia o formulário. */}
      <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
        placeholder="Procurar trabalhador ou empresa" aria-label="Procurar trabalhador ou empresa" className="campo max-w-sm" />
      <div className="max-h-72 space-y-3 overflow-y-auto rounded-md border border-line p-3">
        {empresas.map(([id, nome]) => {
          const seus = pessoas.filter((p) => p.empresa_id === id && visivel(p));
          if (!seus.length) return null;
          const todos = seus.every((p) => escolhidos.has(p.id));
          return (
            <div key={id}>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={todos} onChange={() => mudar(seus.map((p) => p.id), !todos)} aria-label={`Todos de ${nome}`} /> {nome}
              </label>
              <div className="mt-1 grid gap-x-4 gap-y-1 pl-6 sm:grid-cols-2 lg:grid-cols-3">
                {seus.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={escolhidos.has(p.id)} onChange={(e) => mudar([p.id], e.target.checked)} /> {p.nome}
                  </label>
                ))}
              </div>
            </div>
          );
        })}
        {!pessoas.some(visivel) && <p className="text-sm text-muted">Nenhum trabalhador encontrado.</p>}
      </div>
    </fieldset>
  );
}
