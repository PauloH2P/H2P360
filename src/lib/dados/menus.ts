import "server-only";
import { cache } from "react";
import { sql } from "@/lib/db";
import { MENU_PADRAO, type AreaDados, type DadosMenu, type ItemDados } from "@/lib/menu";

/** Menus guardados na base de dados. Sem as tabelas (migração 0008 por aplicar) ou vazias, usa os do código. */
export const lerMenus = cache(async (): Promise<DadosMenu & { daBD: boolean }> => {
  try {
    const [areas, itens] = await Promise.all([
      sql<AreaDados[]>`select codigo, rotulo, titulo, ordem, visivel from menu_areas`,
      // perfis vem por jsonb para funcionar também antes da migração 0010 (sem a coluna dá null).
      sql<ItemDados[]>`select id, area_codigo, rotulo, pagina, modulo, ordem, visivel, to_jsonb(m) -> 'perfis' as perfis from menu_itens m`,
    ]);
    if (areas.length) return { areas: [...areas], itens: [...itens], daBD: true };
  } catch (e) {
    if ((e as { code?: string }).code !== "42P01") throw e; // 42P01 = tabela não existe
  }
  return { ...MENU_PADRAO, daBD: false };
});

export type DadosArea = { codigo: string; rotulo: string; titulo: string; ordem: number; visivel: boolean };
export type DadosItem = { area_codigo: string; rotulo: string; pagina: string | null; modulo: string; ordem: number; visivel: boolean; perfis: string[] };

export async function guardarAreaBD(nova: boolean, a: DadosArea) {
  if (nova) {
    await sql`insert into menu_areas (codigo, rotulo, titulo, ordem, visivel) values (${a.codigo}, ${a.rotulo}, ${a.titulo}, ${a.ordem}, ${a.visivel})`;
  } else {
    await sql`update menu_areas set rotulo = ${a.rotulo}, titulo = ${a.titulo}, ordem = ${a.ordem}, visivel = ${a.visivel} where codigo = ${a.codigo}`;
  }
}

/** Quem vê: junta ou tira um perfil dos submenus visíveis que abrem uma página. */
export async function guardarPaginasPerfilBD(perfil: string, ids: string[]) {
  await sql`update menu_itens set atualizado_em = now(),
                   perfis = case when id = any(${ids}::uuid[]) then array_append(array_remove(perfis, ${perfil}), ${perfil}) else array_remove(perfis, ${perfil}) end
             where pagina is not null and visivel`;
}

export async function guardarItemBD(id: string | null, i: DadosItem) {
  if (id) {
    await sql`update menu_itens set area_codigo = ${i.area_codigo}, rotulo = ${i.rotulo}, pagina = ${i.pagina}, modulo = ${i.modulo}, perfis = ${i.perfis},
                ordem = ${i.ordem}, visivel = ${i.visivel}, atualizado_em = now() where id = ${id}`;
  } else {
    await sql`insert into menu_itens (area_codigo, rotulo, pagina, modulo, ordem, visivel, perfis)
              values (${i.area_codigo}, ${i.rotulo}, ${i.pagina}, ${i.modulo}, ${i.ordem}, ${i.visivel}, ${i.perfis})`;
  }
}
