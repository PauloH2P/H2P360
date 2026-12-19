import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { lerSessao } from "@/lib/seguranca/sessao";
import { registarEvento } from "@/lib/seguranca/registo";

export type Sessao = {
  tokenHash: string;
  colaborador: { id: string; nome: string; email: string | null; perfil: "admin" | "colaborador" };
  admin: boolean;
};

/** Sessão do pedido atual (validada na base de dados). Redireciona para /login se não houver. */
export const getSessao = cache(async (): Promise<Sessao> => {
  const s = await lerSessao();
  if (!s) redirect("/login");
  return { ...s, admin: s.colaborador.perfil === "admin" };
});

/** Só administradores. Qualquer outra pessoa é enviada para o início e a tentativa fica registada. */
export async function exigirAdmin() {
  const s = await getSessao();
  if (!s.admin) {
    await registarEvento("acesso_admin_negado", "aviso", { colaboradorId: s.colaborador.id, email: s.colaborador.email });
    redirect("/");
  }
  return s;
}
