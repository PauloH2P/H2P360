"use client";

import { useActionState } from "react";
import { mudarPassword, type EstadoConta } from "./acoes";

export function FormMudarPassword({ email, minimo }: { email: string | null; minimo: number }) {
  const [estado, acao, pendente] = useActionState<EstadoConta, FormData>(mudarPassword, {});
  return (
    <form action={acao} className="max-w-sm space-y-3">
      {email && <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />}
      <div>
        <label className="rotulo" htmlFor="atual">Password atual</label>
        <input id="atual" name="atual" type="password" required maxLength={128} autoComplete="current-password" className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="nova">Nova password</label>
        <input id="nova" name="nova" type="password" required minLength={minimo} maxLength={128} autoComplete="new-password" className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="confirmar">Confirmar nova password</label>
        <input id="confirmar" name="confirmar" type="password" required minLength={minimo} maxLength={128} autoComplete="new-password" className="campo" />
      </div>
      {estado.erro && <p className="text-sm text-red-600" role="alert" data-erro>{estado.erro}</p>}
      {estado.ok && <p className="text-sm text-green-700" role="status">{estado.ok}</p>}
      <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Mudar password"}</button>
    </form>
  );
}
