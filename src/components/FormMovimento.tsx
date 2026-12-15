"use client";

import { useActionState } from "react";
import { movimentarFerramenta, type Resultado } from "@/app/(app)/acoes";

export function FormMovimento({
  ferramentaId,
  atualId,
  colaboradores,
  compacto = false,
}: {
  ferramentaId: string;
  atualId: string | null;
  colaboradores: { id: string; nome: string }[];
  compacto?: boolean;
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(movimentarFerramenta, {});
  return (
    <form action={acao} className={compacto ? "flex flex-wrap items-center gap-2" : "space-y-3"}>
      <input type="hidden" name="ferramenta_id" value={ferramentaId} />
      <div className={compacto ? "" : "w-full"}>
        {!compacto && <label className="rotulo" htmlFor={`para-${ferramentaId}`}>Passar para</label>}
        <select
          id={`para-${ferramentaId}`}
          name="para"
          defaultValue={atualId ?? ""}
          className="campo"
          aria-label="Passar para"
        >
          <option value="">Armazém</option>
          {colaboradores.map((c) => (
            <option key={c.id} value={c.id}>{c.nome}</option>
          ))}
        </select>
      </div>
      {!compacto && (
        <div>
          <label className="rotulo" htmlFor={`notas-${ferramentaId}`}>Notas (opcional)</label>
          <input id={`notas-${ferramentaId}`} name="notas" className="campo" placeholder="Ex.: entregue em mão" />
        </div>
      )}
      <button className={compacto ? "btn-sec py-1.5" : "btn"} disabled={pendente}>
        {pendente ? "A guardar…" : "Transferir"}
      </button>
      {estado.erro && <p className="text-sm text-red-600">{estado.erro}</p>}
      {estado.ok && <p className="text-sm text-green-700">{estado.ok}</p>}
    </form>
  );
}
