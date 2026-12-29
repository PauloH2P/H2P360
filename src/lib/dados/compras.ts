import "server-only";
import { sql } from "@/lib/db";
import { lerTiposFornecedor, type TipoFornecedor } from "@/lib/compras";
import { ErroApp } from "./erros";
import { eUuid } from "./colaboradores";

// ---------- Famílias ----------

export type Familia = { codigo: string; nome: string; ativa: boolean; n_artigos: number; n_fornecedores: number };
export const listarFamilias = (estado: FiltroEstado = "todos") => sql<Familia[]>`
  select f.codigo, f.nome, f.ativa,
         (select count(*)::int from artigos a where a.familia_codigo = f.codigo) as n_artigos,
         (select count(*)::int from fornecedor_familias ff where ff.familia_codigo = f.codigo) as n_fornecedores
    from familias f
   where ${estado === "ativos" ? sql`f.ativa` : estado === "inativos" ? sql`not f.ativa` : sql`true`}
   order by f.codigo`;

export async function guardarFamiliaBD(d: { codigo: string; nome: string; ativa: boolean }) {
  await sql`insert into familias (codigo, nome, ativa) values (${d.codigo}, ${d.nome}, ${d.ativa})
            on conflict (codigo) do update set nome = excluded.nome, ativa = excluded.ativa`;
}

// ---------- Fornecedores ----------

export type FornecedorLista = {
  id: string; codigo_erp: string | null; nome: string; nif: string | null; email: string | null; telemovel: string | null;
  localidade: string | null; ativo: boolean; tipos: TipoFornecedor[]; familias: string[]; n_encomendas: number;
};

export async function listarFornecedores(f: { q?: string; familia?: string; tipo?: TipoFornecedor | "sem"; semEmail?: boolean; inativos?: boolean }) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql<FornecedorLista[]>`
    select p.id, p.codigo_erp, p.nome, p.nif, p.email, p.telemovel, p.localidade, p.ativo, p.tipos,
           coalesce((select array_agg(ff.familia_codigo order by ff.familia_codigo) from fornecedor_familias ff where ff.fornecedor_id = p.id), '{}') as familias,
           (select count(*)::int from documentos d where d.fornecedor_id = p.id) as n_encomendas
      from fornecedores p
     where true
       ${f.inativos ? sql`` : sql`and p.ativo`}
       ${q ? sql`and (p.nome ilike ${q} or p.nif ilike ${q} or p.codigo_erp ilike ${q} or p.email ilike ${q})` : sql``}
       ${f.familia ? sql`and exists (select 1 from fornecedor_familias ff where ff.fornecedor_id = p.id and ff.familia_codigo = ${f.familia})` : sql``}
       ${f.tipo === "sem" ? sql`and p.tipos = '{}'` : f.tipo ? sql`and ${f.tipo} = any(p.tipos)` : sql``}
       ${f.semEmail ? sql`and p.email is null` : sql``}
     order by lower(p.nome) limit 1000`;
}

export const listaFornecedores = () =>
  sql<{ id: string; nome: string }[]>`select id, nome from fornecedores where ativo order by lower(nome)`;

export type Fornecedor = FornecedorLista & {
  telefone: string | null; contacto: string | null; morada: string | null; codigo_postal: string | null;
  condicoes_pagamento: string | null; notas: string | null;
};

export async function obterFornecedor(id: string): Promise<Fornecedor | null> {
  if (!eUuid(id)) return null;
  const [f] = await sql<Fornecedor[]>`
    select p.*, coalesce((select array_agg(ff.familia_codigo order by ff.familia_codigo) from fornecedor_familias ff where ff.fornecedor_id = p.id), '{}') as familias,
           (select count(*)::int from documentos d where d.fornecedor_id = p.id) as n_encomendas
      from fornecedores p where p.id = ${id}`;
  return f ?? null;
}

export type DadosFornecedor = Omit<Fornecedor, "id" | "familias" | "n_encomendas"> & { familias: string[] };

export async function guardarFornecedorBD(id: string | null, d: DadosFornecedor): Promise<string> {
  return sql.begin(async (tx) => {
    const { familias, ...c } = d;
    let fid = id;
    if (fid) {
      const r = await tx`update fornecedores set ${tx(c)} where id = ${fid}`;
      if (!r.count) throw new ErroApp("Fornecedor não encontrado.");
      await tx`delete from fornecedor_familias where fornecedor_id = ${fid}`;
    } else {
      [{ id: fid }] = await tx<{ id: string }[]>`insert into fornecedores ${tx(c)} returning id`;
    }
    if (familias.length) {
      await tx`insert into fornecedor_familias ${tx(familias.map((familia_codigo) => ({ fornecedor_id: fid!, familia_codigo })))}`;
    }
    return fid!;
  });
}

/** Acrescenta ou retira tipos a vários fornecedores de uma vez, sem mexer nos outros tipos que já têm. */
export async function marcarTiposFornecedoresBD(ids: string[], tipos: TipoFornecedor[], retirar: boolean) {
  return sql.begin(async (tx) => {
    const atuais = await tx<{ id: string; tipos: string[] }[]>`select id, tipos from fornecedores where id = any(${ids}::uuid[]) for update`;
    const grupos = new Map<string, { tipos: TipoFornecedor[]; ids: string[] }>(); // fornecedores que ficam com os mesmos tipos
    for (const f of atuais) {
      const novos = lerTiposFornecedor(retirar ? f.tipos.filter((t) => !(tipos as string[]).includes(t)) : [...f.tipos, ...tipos]);
      const g = grupos.get(novos.join()) ?? { tipos: novos, ids: [] };
      g.ids.push(f.id);
      grupos.set(novos.join(), g);
    }
    for (const g of grupos.values()) await tx`update fornecedores set tipos = ${g.tipos} where id = any(${g.ids}::uuid[])`;
    return atuais.length;
  });
}

// ---------- Artigos ----------

export type Artigo = {
  id: string; referencia: string; designacao: string; familia_codigo: string | null; unidade: string; marca: string | null;
  preco_custo: number | null; preco1: number | null; preco2: number | null; preco3: number | null;
  preco_atualizado_em: string | null; visivel_app: boolean; ativo: boolean;
};
const colsArtigo = () => sql`id, referencia, designacao, familia_codigo, unidade, marca, preco_custo::float8 as preco_custo,
  preco1::float8 as preco1, preco2::float8 as preco2, preco3::float8 as preco3, preco_atualizado_em, visivel_app, ativo`;

/** Filtro comum às listas: ativos (por omissão), inativos ou todos. */
export type FiltroEstado = "ativos" | "inativos" | "todos";
export const lerEstado = (v: unknown): FiltroEstado => (v === "inativos" || v === "todos" ? v : "ativos");

export async function listarArtigos(f: { q?: string; familia?: string; semPreco?: boolean; estado?: FiltroEstado }) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const estado = f.estado ?? "ativos";
  return sql<Artigo[]>`
    select ${colsArtigo()}
      from artigos
     where true
       ${estado === "ativos" ? sql`and ativo` : estado === "inativos" ? sql`and not ativo` : sql``}
       ${q ? sql`and (referencia ilike ${q} or designacao ilike ${q} or marca ilike ${q})` : sql``}
       ${f.familia ? sql`and familia_codigo = ${f.familia}` : sql``}
       ${f.semPreco ? sql`and coalesce(preco_custo, 0) = 0` : sql``}
     order by referencia limit 2000`;
}

export async function obterArtigo(id: string): Promise<Artigo | null> {
  if (!eUuid(id)) return null;
  const [a] = await sql<Artigo[]>`select ${colsArtigo()} from artigos where id = ${id}`;
  return a ?? null;
}

export type DadosArtigo = Omit<Artigo, "id" | "preco_atualizado_em">;

export async function guardarArtigoBD(id: string | null, d: DadosArtigo): Promise<string> {
  if (id) {
    const [antes] = await sql<{ preco_custo: number | null }[]>`select preco_custo::float8 as preco_custo from artigos where id = ${id}`;
    if (!antes) throw new ErroApp("Artigo não encontrado.");
    const mudouPreco = antes.preco_custo !== d.preco_custo;
    await sql`update artigos set ${sql(d)} ${mudouPreco ? sql`, preco_atualizado_em = current_date` : sql``} where id = ${id}`;
    return id;
  }
  const [r] = await sql<{ id: string }[]>`
    insert into artigos ${sql({ ...d, preco_atualizado_em: d.preco_custo != null ? new Date().toISOString().slice(0, 10) : null })} returning id`;
  return r.id;
}

// ---------- Obras (tabela da migração 0012) ----------

export const listaObras = () =>
  sql<{ id: string; codigo: string; nome: string }[]>`select id, codigo, nome from obras where estado <> 'fechada' order by codigo`;

// Custos por obra: ver src/lib/dados/docs.ts (os documentos substituíram as encomendas, migração 0018).
export { custosPorObra, custosObraPorFornecedor, type CustoObra } from "./docs";
