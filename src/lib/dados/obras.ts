import "server-only";
import { pode, podeTodos, type Acao, type Quem } from "@/lib/permissoes";
import { sql } from "@/lib/db";
import { eUuid } from "./colaboradores";
import { valorComTM } from "./trabalhos-mais";

export type ObraLista = {
  id: string; codigo: string; nome: string; estado: string; localidade: string | null;
  data_inicio: string | null; data_fim_prevista: string | null; valor_adjudicado: number | null;
  cliente: string | null; diretor: string | null; encarregado: string | null;
  custo_mo: number; horas: number;
};

/** Obras da pessoa: com âmbito "próprio", só aquelas em que é diretor de obra ou encarregado. */
export async function listarObras(q: Quem, f: { estado?: string; texto?: string; ano?: number }) {
  const todas = podeTodos(q, "obras", "ver");
  const eu = q.colaborador.id;
  const t = f.texto ? `%${f.texto.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql<ObraLista[]>`
    select o.id, o.codigo, o.nome, o.estado, o.localidade, o.data_inicio, o.data_fim_prevista, ${valorComTM()}::float8 as valor_adjudicado,
           cl.nome as cliente, d.nome as diretor, e.nome as encarregado,
           coalesce(h.custo, 0)::float8 as custo_mo, coalesce(h.horas, 0)::float8 as horas
      from obras o
      left join empresas cl on cl.id = o.cliente_id
      left join colaboradores d on d.id = o.diretor_obra_id
      left join colaboradores e on e.id = o.encarregado_id
      left join lateral (
        select sum(r.custo) as custo,
               sum(r.h_normal + r.h_extra + r.h_noturna + r.h_sab + r.h_sab_extra + r.h_sab_noturna + r.h_dom + r.h_dom_extra + r.h_dom_noturna) as horas
          from registos_horas r where r.obra_id = o.id) h on true
     where true
       ${todas ? sql`` : sql`and (o.diretor_obra_id = ${eu} or o.encarregado_id = ${eu})`}
       ${f.estado ? sql`and o.estado = ${f.estado}` : sql``}
       ${t ? sql`and (o.codigo ilike ${t} or o.nome ilike ${t} or cl.nome ilike ${t} or o.localidade ilike ${t})` : sql``}
       ${f.ano ? sql`and (extract(year from coalesce(o.data_inicio, o.criado_em::date)) = ${f.ano} or extract(year from o.data_fim_prevista) = ${f.ano})` : sql``}
     order by o.codigo desc`;
}

export type Obra = {
  id: string; codigo: string; nome: string; estado: string; morada: string | null; localidade: string | null; codigo_postal: string | null;
  cliente_id: string | null; dono_obra_id: string | null; diretor_obra_id: string | null; encarregado_id: string | null;
  cliente: string | null; dono_obra: string | null; diretor: string | null; encarregado: string | null;
  data_adjudicacao: string | null; data_inicio: string | null; data_fim_prevista: string | null; data_fecho: string | null;
  valor_adjudicado: number | null; margem_prevista_pct: number | null; pasta_sharepoint: string | null; notas: string | null;
};

export async function obterObra(id: string): Promise<Obra | null> {
  if (!eUuid(id)) return null;
  const [o] = await sql<Obra[]>`
    select o.id, o.codigo, o.nome, o.estado, o.morada, o.localidade, o.codigo_postal, o.cliente_id, o.dono_obra_id, o.diretor_obra_id, o.encarregado_id,
           cl.nome as cliente, dn.nome as dono_obra, d.nome as diretor, e.nome as encarregado,
           o.data_adjudicacao, o.data_inicio, o.data_fim_prevista, o.data_fecho, o.valor_adjudicado, o.margem_prevista_pct,
           o.pasta_sharepoint, o.notas
      from obras o
      left join empresas cl on cl.id = o.cliente_id
      left join empresas dn on dn.id = o.dono_obra_id
      left join colaboradores d on d.id = o.diretor_obra_id
      left join colaboradores e on e.id = o.encarregado_id
     where o.id = ${id}`;
  return o ?? null;
}

export async function guardarPastaObraBD(id: string, link: string) {
  await sql`update obras set pasta_sharepoint = ${link} where id = ${id}`;
}

/** Com âmbito "próprio": a obra é sua se for o diretor de obra ou o encarregado. */
export const podeNaObra = (q: Quem, o: { diretor_obra_id: string | null; encarregado_id: string | null }, acao: Acao, modulo: "obras" | "distribuicao" = "obras") =>
  pode(q, modulo, acao, o.diretor_obra_id) || pode(q, modulo, acao, o.encarregado_id);

/** Obras abertas para escolher num formulário (horas). Com âmbito "próprio" em horas, só as suas. */
export async function obrasParaEscolher(q: Quem) {
  const todas = podeTodos(q, "horas", "criar") || podeTodos(q, "obras", "ver");
  const eu = q.colaborador.id;
  return sql<{ id: string; codigo: string; nome: string }[]>`
    select id, codigo, nome from obras
     where estado in ('em_preparacao', 'em_curso', 'suspensa')
       ${todas ? sql`` : sql`and (diretor_obra_id = ${eu} or encarregado_id = ${eu}
              or exists (select 1 from obra_trabalhadores ot where ot.obra_id = obras.id and ot.colaborador_id = ${eu}))`}
     order by codigo desc`;
}

export type DadosObra = {
  codigo: string; nome: string; estado: string; cliente_id: string | null; dono_obra_id: string | null;
  morada: string | null; localidade: string | null; codigo_postal: string | null; diretor_obra_id: string | null; encarregado_id: string | null;
  data_adjudicacao: string | null; data_inicio: string | null; data_fim_prevista: string | null; data_fecho: string | null;
  valor_adjudicado: number | null; margem_prevista_pct: number | null; pasta_sharepoint: string | null; notas: string | null;
};

export async function criarObra(d: DadosObra, por: string) {
  const [o] = await sql<{ id: string }[]>`insert into obras ${sql({ ...d, criado_por: por })} returning id`;
  return o.id;
}

export async function atualizarObra(id: string, d: DadosObra) {
  await sql`update obras set ${sql(d)} where id = ${id}`;
}

export const subempreiteirosDaObra = (obraId: string) => sql<{
  empresa_id: string; nome: string; trabalhos: string | null; valor_contratado: number | null;
}[]>`
  select oe.empresa_id, e.nome, oe.trabalhos, oe.valor_contratado
    from obra_empresas oe join empresas e on e.id = oe.empresa_id
   where oe.obra_id = ${obraId} order by e.nome`;

export async function juntarSubempreiteiro(obraId: string, empresaId: string, trabalhos: string | null, valor?: number | null) {
  await sql`insert into obra_empresas (obra_id, empresa_id, trabalhos, valor_contratado) values (${obraId}, ${empresaId}, ${trabalhos}, ${valor ?? null})
            on conflict (obra_id, empresa_id) do update set trabalhos = excluded.trabalhos
            ${valor === undefined ? sql`` : sql`, valor_contratado = excluded.valor_contratado`}`;
}

export async function retirarSubempreiteiro(obraId: string, empresaId: string) {
  await sql`delete from obra_empresas where obra_id = ${obraId} and empresa_id = ${empresaId}`;
}

/** Mão de obra da obra por mês e por pessoa. */
export const maoDeObraDaObra = (obraId: string) => sql<{
  mes: string; pessoa: string; empresa: string | null; horas: number; custo: number | null; sem_custo: number;
}[]>`
  select to_char(r.data, 'YYYY-MM') as mes, c.nome as pessoa, case when e.e_propria then null else e.nome end as empresa,
         sum(r.h_normal + r.h_extra + r.h_noturna + r.h_sab + r.h_sab_extra + r.h_sab_noturna + r.h_dom + r.h_dom_extra + r.h_dom_noturna)::float8 as horas,
         sum(r.custo)::float8 as custo, count(*) filter (where r.custo is null)::int as sem_custo
    from registos_horas r
    join colaboradores c on c.id = r.colaborador_id
    join empresas e on e.id = c.empresa_id
   where r.obra_id = ${obraId}
   group by 1, 2, 3 order by 1 desc, 2`;

// ---------- Trabalhadores na obra ----------

export const trabalhadoresDaObra = (obraId: string) => sql<{
  colaborador_id: string; nome: string; categoria: string | null; empresa: string | null; empresa_id: string; funcao: string | null;
}[]>`
  select ot.colaborador_id, c.nome, c.categoria, case when e.e_propria then null else e.nome end as empresa, e.id as empresa_id, ot.funcao
    from obra_trabalhadores ot
    join colaboradores c on c.id = ot.colaborador_id
    join empresas e on e.id = c.empresa_id
   where ot.obra_id = ${obraId}
   order by e.e_propria desc, e.nome, c.nome`;

export type ObraAfeta = {
  id: string; codigo: string; nome: string; estado: string; diretor_obra_id: string | null; encarregado_id: string | null;
  trabalhos: string | null; valor_contratado: number | null; trabalhadores: { id: string; nome: string; funcao: string | null }[];
};
/** Obras em que a empresa está, com os trabalhadores dela em cada uma. A H2P não se atribui à obra: conta quem lá tem trabalhadores. */
export const obrasAfetas = (empresaId: string) => sql<ObraAfeta[]>`
  select o.id, o.codigo, o.nome, o.estado, o.diretor_obra_id, o.encarregado_id, oe.trabalhos, oe.valor_contratado, t.lista as trabalhadores
    from obras o
    left join obra_empresas oe on oe.obra_id = o.id and oe.empresa_id = ${empresaId}
    cross join lateral (select coalesce(json_agg(json_build_object('id', c.id, 'nome', c.nome, 'funcao', ot.funcao) order by c.nome), '[]') as lista
                          from obra_trabalhadores ot join colaboradores c on c.id = ot.colaborador_id
                         where ot.obra_id = o.id and c.empresa_id = ${empresaId}) t
   where oe.obra_id is not null or json_array_length(t.lista) > 0
   order by o.estado in ('concluida', 'fechada'), o.codigo desc`;

/** Obras abertas a que se pode atribuir uma empresa ou um trabalhador. */
export const obrasParaAfetar = () => sql<{ id: string; codigo: string; nome: string; diretor_obra_id: string | null; encarregado_id: string | null }[]>`
  select id, codigo, nome, diretor_obra_id, encarregado_id from obras where estado in ('em_preparacao', 'em_curso', 'suspensa') order by codigo desc`;

export async function atribuirTrabalhador(obraId: string, colaboradorId: string, funcao: string | null, por: string) {
  await sql`insert into obra_trabalhadores (obra_id, colaborador_id, funcao, criado_por) values (${obraId}, ${colaboradorId}, ${funcao}, ${por})`;
}

export async function retirarTrabalhador(obraId: string, colaboradorId: string) {
  await sql`delete from obra_trabalhadores where obra_id = ${obraId} and colaborador_id = ${colaboradorId}`;
}

/** Obras em que um trabalhador está. */
export const obrasDoTrabalhador = (colaboradorId: string) => sql<{ id: string; codigo: string; nome: string; estado: string; funcao: string | null }[]>`
  select o.id, o.codigo, o.nome, o.estado, ot.funcao
    from obra_trabalhadores ot join obras o on o.id = ot.obra_id
   where ot.colaborador_id = ${colaboradorId}
   order by o.estado = 'fechada', o.codigo desc`;
