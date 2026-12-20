"use client";

import { useActionState } from "react";
import { guardarIndicadores, type Resultado } from "@/app/(app)/acoes";
import { semReiniciar } from "@/lib/formulario";

type Opcao = { id: string; titulo: string; descricao: string; ativo: boolean };

export function EscolherIndicadores({ opcoes }: { opcoes: Opcao[] }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarIndicadores, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {opcoes.map((o) => (
          <label key={o.id} className="flex cursor-pointer items-start gap-2 rounded-md border border-line bg-surface-200 p-3 hover:bg-surface-100">
            <input type="checkbox" name="indicador" value={o.id} defaultChecked={o.ativo} className="mt-1 h-4 w-4 accent-[var(--brand-ink)]" />
            <span><span className="block text-sm font-semibold">{o.titulo}</span><span className="block text-xs text-muted">{o.descricao}</span></span>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Guardar escolha"}</button>
        {estado.erro && <p className="text-sm text-negative" role="alert">{estado.erro}</p>}
        {estado.ok && <p className="text-sm text-positive" role="status">{estado.ok}</p>}
      </div>
    </form>
  );
}
