"use client";

import { Fragment, useActionState, useState, type ReactNode } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import { semReiniciar } from "@/lib/formulario";

/** Formulário ligado a uma ação do servidor. `limpar`: esvazia os campos depois de gravar. `confirmar`: pergunta antes de enviar. */
export function FormAcao({ acao, botao, children, className = "grid gap-3 sm:grid-cols-3", limpar, confirmar, sec }: {
  acao: (s: Resultado, fd: FormData) => Promise<Resultado>; botao: string; children?: ReactNode; className?: string;
  limpar?: boolean; confirmar?: string; sec?: boolean;
}) {
  const [{ estado, gravados }, exec, pendente] = useActionState<{ estado: Resultado; gravados: number }, FormData>(async (a, fd) => {
    const r = await acao(a.estado, fd);
    return { estado: r, gravados: a.gravados + (r?.ok ? 1 : 0) };
  }, { estado: {}, gravados: 0 });
  const [aConfirmar, setAConfirmar] = useState(false);
  const enviar = semReiniciar(exec);
  const classe = sec ? "btn-sec" : "btn";
  return (
    <form
      onSubmit={(e) => {
        if (confirmar && !aConfirmar) { e.preventDefault(); setAConfirmar(true); return; }
        setAConfirmar(false);
        enviar(e);
      }}
      className={className}
    >
      {/* Um envio com sucesso muda a chave e os campos voltam vazios; um erro mantém o que foi escrito. */}
      <Fragment key={limpar ? gravados : 0}>{children}</Fragment>
      <div className="col-span-full flex flex-wrap items-center gap-3">
        {confirmar && aConfirmar && <span className="text-sm">{confirmar}</span>}
        <button className={classe} disabled={pendente}>{pendente ? "A guardar…" : aConfirmar ? `Sim, ${botao.toLowerCase()}` : botao}</button>
        {aConfirmar && <button type="button" className="text-sm text-muted underline" onClick={() => setAConfirmar(false)}>Cancelar</button>}
        {estado?.erro && <p className="text-sm text-negative" role="alert">{estado.erro}</p>}
        {estado?.ok && <p className="text-sm text-positive" role="status">{estado.ok}</p>}
      </div>
    </form>
  );
}
