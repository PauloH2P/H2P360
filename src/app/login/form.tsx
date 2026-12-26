"use client";

import { useActionState, useState } from "react";
import { entrar, type EstadoLogin } from "./acoes";

export function FormLogin() {
  const [estado, acao, pendente] = useActionState<EstadoLogin, FormData>(entrar, {});
  const [mostrar, setMostrar] = useState(false);
  return (
    <form action={acao} onSubmit={() => setMostrar(false)} className="space-y-4">
      <div>
        <label className="rotulo" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="username" defaultValue={estado.email} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="password">Password</label>
        <div className="relative">
          <input id="password" name="password" type={mostrar ? "text" : "password"} required maxLength={128} autoComplete="current-password"
            autoCapitalize="none" autoCorrect="off" spellCheck={false} className="campo pr-11 [&::-ms-reveal]:hidden" />
          <button type="button" onClick={() => setMostrar((m) => !m)} aria-label="Mostrar password" aria-pressed={mostrar} aria-controls="password"
            title={mostrar ? "Ocultar password" : "Mostrar password"}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40">
            <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
              <circle cx={12} cy={12} r={3} />
              {mostrar && <path d="M4 4l16 16" />}
            </svg>
          </button>
        </div>
      </div>
      {estado.erro && <p className="text-sm text-negative" role="alert" data-erro>{estado.erro}</p>}
      <button className="btn w-full" disabled={pendente}>{pendente ? "A entrar…" : "Entrar"}</button>
    </form>
  );
}
