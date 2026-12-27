"use client";

import { useActionState } from "react";
import { CampoPassword } from "@/components/CampoPassword";
import { entrar, type EstadoLogin } from "./acoes";

export function FormLogin() {
  const [estado, acao, pendente] = useActionState<EstadoLogin, FormData>(entrar, {});
  return (
    <form action={acao} className="space-y-4">
      <div>
        <label className="rotulo" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="username" defaultValue={estado.email} className="campo" />
      </div>
      <CampoPassword id="password" rotulo="Password" autoComplete="current-password" />
      {estado.erro && <p className="text-sm text-negative" role="alert" data-erro>{estado.erro}</p>}
      <button className="btn w-full" disabled={pendente}>{pendente ? "A entrar…" : "Entrar"}</button>
    </form>
  );
}
