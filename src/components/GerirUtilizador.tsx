"use client";

import { useActionState } from "react";
import { PERFIS } from "@/lib/permissoes";
import { gerirUtilizador, type ResultadoUtilizador } from "@/app/(app)/utilizadores/acoes";
import { semReiniciar } from "@/lib/formulario";

export type Utilizador = {
  id: string;
  nome: string;
  email: string | null;
  perfil: string;
  ativo: boolean;
  temConta: boolean;
  bloqueada: boolean;
  sessoes: number;
  proprio: boolean;
};

function Mensagem({ estado }: { estado: ResultadoUtilizador }) {
  if (estado.erro) return <p className="w-full text-sm text-negative">{estado.erro}</p>;
  if (!estado.ok) return null;
  return (
    <div className="w-full space-y-1">
      <p className="text-sm text-positive">{estado.ok}</p>
      {estado.link && (
        <input readOnly value={estado.link} className="campo font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Link para definir a password" />
      )}
    </div>
  );
}

function Acao({ u, acao, children, rotulo, perigo }: {
  u: Utilizador; acao: string; children?: React.ReactNode; rotulo: string; perigo?: boolean;
}) {
  const [estado, enviar, pendente] = useActionState<ResultadoUtilizador, FormData>(gerirUtilizador, {});
  return (
    <form onSubmit={semReiniciar(enviar)} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="colaborador_id" value={u.id} />
      <input type="hidden" name="acao" value={acao} />
      {children}
      <button className={perigo ? "btn bg-negative text-white hover:bg-negative/90" : "btn-sec"} disabled={pendente}>
        {pendente ? "A guardar…" : rotulo}
      </button>
      <Mensagem estado={estado} />
    </form>
  );
}

export function GerirUtilizador({ u, comEmail, podeLink }: { u: Utilizador; comEmail: boolean; podeLink: boolean }) {
  return (
    <details className="group">
      <summary className="cursor-pointer text-sm font-medium text-brand-ink hover:underline">Gerir</summary>
      <div className="mt-3 space-y-4 rounded-md bg-surface-100 p-3">
        {!podeLink ? (
          <p className="text-xs text-muted">Os links de password só podem ser gerados por um utilizador com perfil ADMIN.</p>
        ) : u.email ? (
          <div className="space-y-2">
            <p className="text-xs text-muted">
              {u.temConta ? "Redefinir a password" : "Dar acesso"}: a pessoa recebe um link de uso único e escolhe ela própria a password.
            </p>
            <Acao u={u} acao="link" rotulo="Gerar link" />
            {comEmail && <Acao u={u} acao="email" rotulo={`Enviar link para ${u.email}`} />}
          </div>
        ) : (
          <p className="text-sm text-warning">Sem email. Adicione-o na ficha do colaborador.</p>
        )}

        {u.bloqueada && <Acao u={u} acao="desbloquear" rotulo="Desbloquear (tentativas falhadas)" />}
        {u.sessoes > 0 && <Acao u={u} acao="sessoes" rotulo={`Terminar sessões (${u.sessoes})`} />}

        {!u.proprio && (
          <>
            <Acao u={u} acao="perfil" rotulo="Alterar perfil">
              <div>
                <label className="rotulo">Perfil</label>
                <select name="perfil" defaultValue={u.perfil} className="campo">
                  {Object.entries(PERFIS).map(([codigo, nome]) => <option key={codigo} value={codigo}>{nome}</option>)}
                </select>
              </div>
            </Acao>

            <Acao u={u} acao={u.ativo ? "desativar" : "ativar"} rotulo={u.ativo ? "Desativar acesso" : "Reativar acesso"} />

            {u.temConta && (
              <Acao u={u} acao="remover" rotulo="Remover conta" perigo>
                <label className="flex items-center gap-2 text-sm text-muted">
                  <input type="checkbox" name="confirmar" value="sim" required />
                  Confirmo: apagar a conta de login (o colaborador e o histórico ficam)
                </label>
              </Acao>
            )}
          </>
        )}
        {u.proprio && <p className="text-xs text-muted">É a sua conta: perfil, estado e remoção só podem ser alterados por outro administrador.</p>}
      </div>
    </details>
  );
}
