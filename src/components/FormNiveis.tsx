"use client";

import { useActionState } from "react";
import { ACOES, MODULOS, NOMES_ACAO, NOMES_MODULO } from "@/lib/permissoes";
import { guardarNiveis, type Resultado } from "@/app/(app)/acoes";
import { semReiniciar } from "@/lib/formulario";

const COR = { "": "text-muted", proprio: "bg-warning-tint text-warning", todos: "bg-positive-tint text-positive" } as const;
const TEXTO = { "": "—", proprio: "Próprio", todos: "Todos" } as const;

/** Matriz módulo × ação de um perfil. Cada célula: sem acesso, só o próprio, ou todos os registos. */
export function FormNiveis({ perfil, valores, soLeitura }: { perfil: string; valores: Record<string, "proprio" | "todos">; soLeitura: boolean }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(guardarNiveis, {});
  return (
    <form onSubmit={semReiniciar(acao)} className="space-y-3">
      <input type="hidden" name="perfil" value={perfil} />
      <div className="overflow-x-auto">
        <table className="tabela min-w-[760px]">
          <thead>
            <tr><th>Módulo</th>{ACOES.map((a) => <th key={a} className="text-center">{NOMES_ACAO[a]}</th>)}</tr>
          </thead>
          <tbody>
            {MODULOS.map((m) => (
              <tr key={m}>
                <td className="font-medium">{NOMES_MODULO[m]}</td>
                {ACOES.map((a) => {
                  const v = valores[`${m}.${a}`] ?? "";
                  return (
                    <td key={a} className="p-1 text-center">
                      {soLeitura ? (
                        <span className={`inline-block rounded px-2 py-0.5 text-xs ${COR[v]}`}>{TEXTO[v]}</span>
                      ) : (
                        <select name={`${m}.${a}`} defaultValue={v} aria-label={`${NOMES_MODULO[m]}: ${NOMES_ACAO[a]}`}
                                className="w-full rounded border border-line bg-surface-200 px-1 py-1 text-xs">
                          <option value="">—</option>
                          <option value="proprio">Próprio</option>
                          <option value="todos">Todos</option>
                        </select>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!soLeitura && (
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Guardar permissões"}</button>
          {estado.erro && <p className="text-sm text-negative" role="alert">{estado.erro}</p>}
          {estado.ok && <p className="text-sm text-positive" role="status">{estado.ok}</p>}
        </div>
      )}
    </form>
  );
}
