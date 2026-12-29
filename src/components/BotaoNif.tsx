"use client";

import { useRef, useState, useTransition } from "react";
import { procurarNif } from "@/app/(app)/nif-acoes";
import type { DadosNif } from "@/lib/nif";

/** Campos do formulário (atributo name) que o NIF.PT pode preencher. */
type Campo = "nome" | "morada" | "codigo_postal" | "localidade" | "email" | "telefone" | "telemovel";

const eTelemovel = (t: string) => /^(\+?351)?\s*9[1236]/.test(t.replace(/\s/g, ""));

/** Valores a pôr em cada campo; o telefone vai para "telemovel" se for um telemóvel e o formulário tiver esse campo. */
function valores(d: DadosNif, form: HTMLFormElement): Partial<Record<Campo, string>> {
  const v: Partial<Record<Campo, string>> = {
    nome: d.nome, morada: d.morada ?? undefined, codigo_postal: d.codigo_postal ?? undefined,
    localidade: d.localidade ?? undefined, email: d.email ?? undefined,
  };
  if (d.telefone) v[form.elements.namedItem("telemovel") && eTelemovel(d.telefone) ? "telemovel" : "telefone"] = d.telefone;
  return v;
}

/**
 * Botão "Procurar no NIF.PT" ao lado do campo NIF (name="nif") de um formulário.
 * Preenche os campos vazios; os que já têm outro valor só se substituem se o utilizador pedir.
 */
export function BotaoNif() {
  const ref = useRef<HTMLButtonElement>(null);
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro" | "aviso"; texto: string } | null>(null);
  const [diferentes, setDiferentes] = useState<Partial<Record<Campo, string>> | null>(null);

  const campo = (form: HTMLFormElement, nome: string) => {
    const el = form.elements.namedItem(nome);
    return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
  };

  function aplicar(form: HTMLFormElement, v: Partial<Record<Campo, string>>) {
    for (const [nome, valor] of Object.entries(v)) {
      const el = campo(form, nome);
      if (el && valor) el.value = valor;
    }
  }

  function procurar() {
    const form = ref.current?.form;
    const nif = form && campo(form, "nif")?.value;
    if (!form || !nif) { setMsg({ tipo: "erro", texto: "Escreva primeiro o NIF." }); return; }
    setMsg(null); setDiferentes(null);
    iniciar(async () => {
      const r = await procurarNif(nif);
      if (!r.dados) { setMsg({ tipo: "erro", texto: r.erro ?? "Sem resultados." }); return; }
      const v = valores(r.dados, form);
      const vazios: typeof v = {}, outros: typeof v = {};
      for (const [k, valor] of Object.entries(v) as [Campo, string][]) {
        const atual = campo(form, k)?.value.trim();
        if (!valor || !campo(form, k)) continue;
        if (!atual) vazios[k] = valor; else if (atual !== valor) outros[k] = valor;
      }
      aplicar(form, vazios);
      const n = Object.keys(vazios).length, m = Object.keys(outros).length;
      const partes = [n ? `Preenchidos ${n} campo(s) com os dados de ${r.dados.nome}.` : `Dados de ${r.dados.nome} encontrados.`];
      if (r.dados.cae) partes.push(`CAE ${r.dados.cae}.`);
      if (r.dados.ativa === false) partes.push("Atenção: o NIF.PT indica que esta entidade não está ativa.");
      setMsg({ tipo: r.dados.ativa === false ? "aviso" : "ok", texto: partes.join(" ") });
      if (m) setDiferentes(outros);
    });
  }

  return (
    <div className="mt-1 space-y-1">
      <button ref={ref} type="button" onClick={procurar} disabled={pendente} className="text-xs text-primary hover:underline">
        {pendente ? "A procurar…" : "🔍 Procurar no NIF.PT"}
      </button>
      {msg && (
        <p role={msg.tipo === "erro" ? "alert" : "status"}
          className={`text-xs ${msg.tipo === "erro" ? "text-negative" : msg.tipo === "aviso" ? "text-warning" : "text-positive"}`}>
          {msg.texto}
        </p>
      )}
      {diferentes && (
        <p className="text-xs text-muted">
          {Object.keys(diferentes).length} campo(s) já tinham outro valor ({Object.keys(diferentes).join(", ").replace("_", " ")}).{" "}
          <button type="button" className="text-primary hover:underline"
            onClick={() => { const f = ref.current?.form; if (f) aplicar(f, diferentes); setDiferentes(null); }}>
            Substituir também
          </button>
        </p>
      )}
    </div>
  );
}
