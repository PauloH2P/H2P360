"use client";

import { useActionState } from "react";
import { pedirLink, type EstadoRecuperar } from "./acoes";

export function FormRecuperar() {
  const [estado, acao, pendente] = useActionState<EstadoRecuperar, FormData>(pedirLink, {});
  if (estado.ok) return <p className="rounded-md bg-positive-tint p-3 text-sm text-positive" role="status">{estado.ok}</p>;
  return (
    <form action={acao} className="space-y-4">
      <div>
        <label className="rotulo" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="username" className="campo" />
      </div>
      {estado.erro && <p className="text-sm text-negative" role="alert" data-erro>{estado.erro}</p>}
      <button className="btn w-full" disabled={pendente}>{pendente ? "A enviar…" : "Enviar link"}</button>
    </form>
  );
}
