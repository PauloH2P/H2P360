import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { lerSessao, type DadosSessao } from "@/lib/seguranca/sessao";
import { registarEvento } from "@/lib/seguranca/registo";
import { ambito, type Acao, type Ambito, type Modulo } from "@/lib/permissoes";

export type Sessao = DadosSessao;

/** Sessão do pedido atual (validada na base de dados, com as permissões do perfil). Redireciona para /login se não houver. */
export const getSessao = cache(async (): Promise<Sessao> => {
  const s = await lerSessao();
  if (!s) redirect("/login");
  return s;
});

/**
 * Exige uma permissão. Por omissão exige o âmbito "todos"; com minimo = "proprio" basta ter a ação.
 * Quem não a tem é enviado para o início e a tentativa fica registada.
 */
export async function exigir(modulo: Modulo, acao: Acao, minimo: Ambito = "todos") {
  const s = await getSessao();
  const a = ambito(s, modulo, acao);
  if (!a || (minimo === "todos" && a !== "todos")) {
    await registarEvento("acesso_negado", "aviso", {
      colaboradorId: s.colaborador.id, email: s.colaborador.email, detalhe: { permissao: `${modulo}.${acao}`, perfil: s.colaborador.perfil },
    });
    redirect("/");
  }
  return s;
}
