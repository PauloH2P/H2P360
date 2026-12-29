"use client";

import { useActionState } from "react";
import { CampoPassword } from "@/components/CampoPassword";
import { definirPassword, type EstadoDefinir } from "./acoes";

export function FormDefinir({ token, email, minimo }: { token: string; email: string | null; minimo: number }) {
  const [estado, acao, pendente] = useActionState<EstadoDefinir, FormData>(definirPassword, {});
  return (
    <form action={acao} className="space-y-4">
      <input type="hidden" name="t" value={token} />
      {email && <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />}
      <CampoPassword id="password" rotulo="Nova password" autoComplete="new-password" minLength={minimo}
        ajuda={`Pelo menos ${minimo} caracteres. Uma frase curta é fácil de lembrar e difícil de adivinhar.`} />
      <CampoPassword id="confirmar" rotulo="Confirmar password" autoComplete="new-password" minLength={minimo} />
      {estado.erro && <p className="text-sm text-negative" role="alert" data-erro>{estado.erro}</p>}
      <button className="btn w-full" disabled={pendente}>{pendente ? "A guardar…" : "Guardar password"}</button>
    </form>
  );
}
