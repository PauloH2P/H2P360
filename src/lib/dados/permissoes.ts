import "server-only";
import { sql } from "@/lib/db";
import type { Acao, Ambito, Modulo, Perfil } from "@/lib/permissoes";

export type LinhaPermissao = { perfil_codigo: string; modulo: string; acao: string; ambito: string };

export const lerMatriz = () => sql<LinhaPermissao[]>`select perfil_codigo, modulo, acao, ambito from permissoes`;

export const contarPorPerfil = () => sql<{ perfil: string; n: number }[]>`
  select perfil_codigo as perfil, count(*)::int as n from colaboradores where ativo group by 1`;

/** Substitui as permissões de um perfil (nunca o ADMIN: a política da BD também o impede). */
export async function guardarPermissoesBD(perfil: Exclude<Perfil, "ADMIN">, linhas: { modulo: Modulo; acao: Acao; ambito: Ambito }[]) {
  await sql.begin(async (tx) => {
    await tx`delete from permissoes where perfil_codigo = ${perfil}`;
    if (linhas.length) {
      await tx`insert into permissoes ${tx(linhas.map((l) => ({ perfil_codigo: perfil, ...l })), "perfil_codigo", "modulo", "acao", "ambito")}`;
    }
  });
}
