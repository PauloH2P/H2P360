"use client";

import { useActionState } from "react";
import { CampoPassword } from "@/components/CampoPassword";
import { mudarPassword, type EstadoConta } from "./acoes";

export function FormMudarPassword({ email, minimo }: { email: string | null; minimo: number }) {
  const [estado, acao, pendente] = useActionState<EstadoConta, FormData>(mudarPassword, {});
  return (
    <form action={acao} className="max-w-sm space-y-3">
      {email && <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />}
      <CampoPassword id="atual" rotulo="Password atual" autoComplete="current-password" />
      <CampoPassword id="nova" rotulo="Nova password" autoComplete="new-password" minLength={minimo} />
      <CampoPassword id="confirmar" rotulo="Confirmar nova password" autoComplete="new-password" minLength={minimo} />
      {estado.erro && <p className="text-sm text-negative" role="alert" data-erro>{estado.erro}</p>}
      {estado.ok && <p className="text-sm text-positive" role="status">{estado.ok}</p>}
      <button className="btn" disabled={pendente}>{pendente ? "A guardar…" : "Mudar password"}</button>
    </form>
  );
}
