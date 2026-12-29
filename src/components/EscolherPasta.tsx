"use client";

import { useState, useTransition } from "react";
import { listarPastasObra } from "@/app/(app)/fluxo-acoes";

/** Local da pasta da obra no SharePoint: mostra o proposto e deixa navegar até outro. `opcional`: pode não se criar a pasta. */
export function EscolherPasta({ inicial, opcional }: { inicial: string; opcional?: boolean }) {
  const [local, setLocal] = useState(inicial);
  const [criar, setCriar] = useState(true);
  const [pastas, setPastas] = useState<string[] | null>(null);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const partes = local.split("/");

  const abrir = (caminho: string) => iniciar(async () => {
    const r = await listarPastasObra(caminho);
    if (!r.pastas) { setErro(r.erro ?? "Não foi possível ler as pastas."); return; }
    setErro(""); setLocal(caminho); setPastas(r.pastas);
  });

  return (
    <fieldset className="col-span-full space-y-2">
      <legend className="rotulo">Local da pasta da obra no SharePoint</legend>
      {opcional && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="criar_pasta" value="sim" checked={criar} onChange={(e) => setCriar(e.target.checked)} /> Criar a pasta da obra
        </label>
      )}
      {criar && (
        <>
          <input type="hidden" name="local_pasta" value={local} />
          <div className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
            <span className="text-muted">GESTAO /</span>
            {partes.map((p, i) => (
              <span key={i}>
                {pastas && i < partes.length - 1
                  ? <button type="button" className="text-brand-ink hover:underline" disabled={pendente} onClick={() => abrir(partes.slice(0, i + 1).join("/"))}>{p}</button>
                  : <strong>{p}</strong>}
                {i < partes.length - 1 && " / "}
              </span>
            ))}
            <button type="button" className="btn-sec ml-2" disabled={pendente} onClick={() => (pastas ? setPastas(null) : abrir(local))}>
              {pendente ? "A abrir…" : pastas ? "Usar este local" : "Escolher outro local"}
            </button>
          </div>
          {pastas && (
            <ul className="max-h-56 overflow-y-auto rounded border border-line text-sm" aria-label="Subpastas">
              {pastas.map((p) => (
                <li key={p}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-brand-tint/40" disabled={pendente} onClick={() => abrir(`${local}/${p}`)}>{p}</button></li>
              ))}
              {!pastas.length && <li className="px-3 py-1.5 text-muted">Sem subpastas.</li>}
            </ul>
          )}
          {erro && <p role="alert" className="text-sm text-negative">{erro}</p>}
          <p className="text-xs text-muted">A pasta fica com o código e o nome da obra e é uma cópia da pasta-modelo.</p>
        </>
      )}
    </fieldset>
  );
}
