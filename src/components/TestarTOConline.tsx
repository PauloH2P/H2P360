"use client";

import { useActionState } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import { testarTOConline } from "@/app/(app)/toconline-acoes";

export function TestarTOConline() {
  const [estado, acao, pendente] = useActionState<Resultado>(testarTOConline, {});
  return (
    <form action={acao} className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
      <button className="btn-sec" disabled={pendente}>{pendente ? "A testar…" : "Testar ligação ao TOConline"}</button>
      <span className="text-xs text-muted">Só lê as séries. Não emite nem comunica nada.</span>
      {estado.erro && <p className="w-full text-sm text-negative" role="alert">{estado.erro}</p>}
      {estado.ok && <p className="w-full text-sm text-positive">{estado.ok}</p>}
    </form>
  );
}
