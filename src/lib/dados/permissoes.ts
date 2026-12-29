import "server-only";
import { sql } from "@/lib/db";
import { MODULOS, type Acao, type ACOES_DOC, type Ambito, type Modulo, type Perfil } from "@/lib/permissoes";

export type LinhaPermissao = { modulo: string; acao: string; ambito: string };
/** Permissões de um perfil num tipo de documento. Inativo = o perfil não usa este tipo (as escolhas ficam guardadas). */
export type PermissaoDoc = { conf_documento_id: string; ativo: boolean } & Record<(typeof ACOES_DOC)[number], Ambito | null>;

export const lerPermissoes = (perfil: Perfil) => sql<LinhaPermissao[]>`select modulo, acao, ambito from permissoes where perfil_codigo = ${perfil}`;
export const lerPermissoesDocs = (perfil: Perfil) => sql<PermissaoDoc[]>`
  select conf_documento_id, ativo, ver, criar, editar, anular, exportar from permissoes_documentos where perfil_codigo = ${perfil}`;

export const contarPorPerfil = () => sql<{ perfil: string; n: number }[]>`
  select perfil_codigo as perfil, count(*)::int as n from colaboradores where ativo group by 1`;

/** Substitui os acessos de um perfil (nunca o ADMIN: as políticas da BD também o impedem). */
export async function guardarNiveisBD(perfil: Exclude<Perfil, "ADMIN">, itensMenu: string[], linhas: { modulo: Modulo; acao: Acao; ambito: Ambito }[], docs: PermissaoDoc[]) {
  await sql.begin(async (tx) => {
    // Quem vê: junta ou tira o perfil dos submenus visíveis que abrem uma página.
    const itens = await tx<{ id: string; perfis: string[] }[]>`
      select id, perfis from menu_itens where pagina is not null and visivel for update`;
    for (const i of itens) {
      const ver = itensMenu.includes(i.id);
      if (ver === i.perfis.includes(perfil)) continue;
      const perfis = ver ? [...i.perfis, perfil] : i.perfis.filter((p) => p !== perfil);
      await tx`update menu_itens set atualizado_em = now(), perfis = ${perfis} where id = ${i.id}`;
    }
    await tx`delete from permissoes where perfil_codigo = ${perfil} and modulo in ${tx([...MODULOS])}`;
    if (linhas.length) {
      await tx`insert into permissoes ${tx(linhas.map((l) => ({ perfil_codigo: perfil, ...l })), "perfil_codigo", "modulo", "acao", "ambito")}`;
    }
    if (docs.length) {
      await tx`insert into permissoes_documentos ${tx(docs.map((d) => ({ perfil_codigo: perfil, ...d })), "perfil_codigo", "conf_documento_id", "ativo", "ver", "criar", "editar", "anular", "exportar")}
               on conflict (perfil_codigo, conf_documento_id) do update set ativo = excluded.ativo, ver = excluded.ver, criar = excluded.criar,
                 editar = excluded.editar, anular = excluded.anular, exportar = excluded.exportar`;
    }
  });
}
