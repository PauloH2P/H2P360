"use client";

import { useActionState } from "react";
import { gerirUtilizador } from "@/app/(app)/utilizadores/acoes";
import type { Resultado } from "@/app/(app)/acoes";

export type Utilizador = {
  id: string;
  nome: string;
  email: string | null;
  perfil: string;
  ativo: boolean;
  temConta: boolean;
  proprio: boolean;
};

function Mensagem({ estado }: { estado: Resultado }) {
  if (estado.erro) return <p className="w-full text-sm text-red-600">{estado.erro}</p>;
  if (estado.ok) return <p className="w-full text-sm text-green-700">{estado.ok}</p>;
  return null;
}

function Acao({ u, acao, children, rotulo, perigo }: {
  u: Utilizador; acao: string; children?: React.ReactNode; rotulo: string; perigo?: boolean;
}) {
  const [estado, enviar, pendente] = useActionState<Resultado, FormData>(gerirUtilizador, {});
  return (
    <form action={enviar} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="colaborador_id" value={u.id} />
      <input type="hidden" name="acao" value={acao} />
      {children}
      <button
        className={perigo ? "btn bg-red-600 hover:bg-red-700" : "btn-sec"}
        disabled={pendente}
      >
        {pendente ? "A guardar…" : rotulo}
      </button>
      <Mensagem estado={estado} />
    </form>
  );
}

export function GerirUtilizador({ u }: { u: Utilizador }) {
  return (
    <details className="group">
      <summary className="cursor-pointer text-sm font-medium text-marca hover:underline">Gerir</summary>
      <div className="mt-3 space-y-4 rounded-lg bg-slate-50 p-3">
        {!u.temConta ? (
          u.email ? (
            <Acao u={u} acao="criar" rotulo="Criar conta">
              <div>
                <label className="rotulo">Password inicial</label>
                <input name="password" type="text" minLength={8} required className="campo" />
              </div>
            </Acao>
          ) : (
            <p className="text-sm text-amber-700">Sem email. Adicione-o na ficha do colaborador.</p>
          )
        ) : (
          <Acao u={u} acao="password" rotulo="Definir nova password">
            <div>
              <label className="rotulo">Nova password</label>
              <input name="password" type="text" minLength={8} required className="campo" />
            </div>
          </Acao>
        )}

        {!u.proprio && (
          <>
            <Acao u={u} acao="perfil" rotulo="Alterar perfil">
              <div>
                <label className="rotulo">Perfil</label>
                <select name="perfil" defaultValue={u.perfil} className="campo">
                  <option value="colaborador">Colaborador</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>
            </Acao>

            <Acao u={u} acao={u.ativo ? "desativar" : "ativar"} rotulo={u.ativo ? "Desativar acesso" : "Reativar acesso"} />

            {u.temConta && (
              <Acao u={u} acao="remover" rotulo="Remover conta" perigo>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" name="confirmar" value="sim" required />
                  Confirmo: apagar a conta de login (o colaborador e o histórico ficam)
                </label>
              </Acao>
            )}
          </>
        )}
        {u.proprio && <p className="text-xs text-slate-500">É a sua conta: perfil, estado e remoção só podem ser alterados por outro administrador.</p>}
      </div>
    </details>
  );
}
