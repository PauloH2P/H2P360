"use client";

import { useActionState } from "react";
import { definirPassword, type EstadoDefinir } from "./acoes";

export function FormDefinir({ token, email, minimo }: { token: string; email: string | null; minimo: number }) {
  const [estado, acao, pendente] = useActionState<EstadoDefinir, FormData>(definirPassword, {});
  return (
    <form action={acao} className="space-y-4">
      <input type="hidden" name="t" value={token} />
      {email && <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />}
      <div>
        <label className="rotulo" htmlFor="password">Nova password</label>
        <input id="password" name="password" type="password" minLength={minimo} maxLength={128} required autoComplete="new-password" className="campo" />
        <p className="mt-1 text-xs text-slate-500">Pelo menos {minimo} caracteres. Uma frase curta é fácil de lembrar e difícil de adivinhar.</p>
      </div>
      <div>
        <label className="rotulo" htmlFor="confirmar">Confirmar password</label>
        <input id="confirmar" name="confirmar" type="password" minLength={minimo} maxLength={128} required autoComplete="new-password" className="campo" />
      </div>
      {estado.erro && <p className="text-sm text-red-600" role="alert" data-erro>{estado.erro}</p>}
      <button className="btn w-full" disabled={pendente}>{pendente ? "A guardar…" : "Guardar password"}</button>
    </form>
  );
}
