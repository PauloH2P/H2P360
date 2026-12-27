"use client";

import { useEffect, useRef, useState } from "react";

/** Caixa de password com botão para mostrar/ocultar os caracteres. Volta a ocultar ao submeter o formulário. */
export function CampoPassword({ id, rotulo, autoComplete, minLength, ajuda }: {
  id: string; rotulo: string; autoComplete: "current-password" | "new-password"; minLength?: number; ajuda?: string;
}) {
  const [mostrar, setMostrar] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = campo.current?.form;
    const ocultar = () => setMostrar(false);
    form?.addEventListener("submit", ocultar);
    return () => form?.removeEventListener("submit", ocultar);
  }, []);
  const nome = rotulo.toLowerCase();
  return (
    <div>
      <label className="rotulo" htmlFor={id}>{rotulo}</label>
      <div className="relative">
        <input ref={campo} id={id} name={id} type={mostrar ? "text" : "password"} required minLength={minLength} maxLength={128} autoComplete={autoComplete}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={ajuda ? `${id}-ajuda` : undefined}
          className="campo pr-11 [&::-ms-reveal]:hidden" />
        <button type="button" onClick={() => setMostrar((m) => !m)} aria-label={`Mostrar ${nome}`} aria-pressed={mostrar} aria-controls={id}
          title={`${mostrar ? "Ocultar" : "Mostrar"} ${nome}`}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40">
          <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
            <circle cx={12} cy={12} r={3} />
            {mostrar && <path d="M4 4l16 16" />}
          </svg>
        </button>
      </div>
      {ajuda && <p id={`${id}-ajuda`} className="mt-1 text-xs text-muted">{ajuda}</p>}
    </div>
  );
}
