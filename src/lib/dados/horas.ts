import "server-only";
import { pode, podeTodos, type Quem } from "@/lib/permissoes";
import { sql } from "@/lib/db";
import { CAMPOS_HORAS, FATORES_PADRAO, custoHoras, type CampoHoras, type Fatores, type Horas } from "@/lib/obras";
import { ErroApp } from "./erros";

export type Registo = Horas & {
  id: string; data: string; tipo: string; obra_id: string | null; obra: string | null;
  colaborador_id: string | null; trabalhador_id: string | null; pessoa: string; empresa: string | null;
  estadia: boolean; obs: string | null; custo: number | null; criado_por: string | null;
};

/** Registos de um mês. Com âmbito "próprio": os que a pessoa lançou e os seus. */
export async function listarRegistos(q: Quem, f: { mes: string; obraId?: string }) {
  const todos = podeTodos(q, "horas", "ver");
  const eu = q.colaborador.id;
  const inicio = `${f.mes}-01`;
  return sql<Registo[]>`
    select r.id, r.data, r.tipo, r.obra_id, o.codigo as obra, r.colaborador_id, r.trabalhador_id,
           coalesce(c.nome, w.nome) as pessoa, e.nome as empresa, r.h_normal::float8 as h_normal, r.h_extra::float8 as h_extra, r.h_noturna::float8 as h_noturna,
           r.h_sab::float8 as h_sab, r.h_sab_extra::float8 as h_sab_extra, r.h_sab_noturna::float8 as h_sab_noturna,
           r.h_dom::float8 as h_dom, r.h_dom_extra::float8 as h_dom_extra, r.h_dom_noturna::float8 as h_dom_noturna,
           r.estadia, r.obs, r.custo::float8 as custo, r.criado_por
      from registos_horas r
      left join obras o on o.id = r.obra_id
      left join colaboradores c on c.id = r.colaborador_id
      left join trabalhadores w on w.id = r.trabalhador_id
      left join empresas e on e.id = w.empresa_id
     where r.data >= ${inicio}::date and r.data < (${inicio}::date + interval '1 month')
       ${f.obraId ? sql`and r.obra_id = ${f.obraId}` : sql``}
       ${todos ? sql`` : sql`and (r.criado_por = ${eu} or r.colaborador_id = ${eu})`}
     order by pessoa, r.data`;
}

/** Pessoas a quem se lançam horas: colaboradores H2P e trabalhadores dos subempreiteiros. */
export const pessoasParaHoras = () => sql<{ valor: string; nome: string; grupo: string }[]>`
  select * from (
    select 'c:' || id as valor, nome, 'H2P' as grupo from colaboradores where ativo
    union all
    select 't:' || w.id, w.nome, e.nome from trabalhadores w join empresas e on e.id = w.empresa_id where w.ativo and e.ativa
  ) p order by grupo = 'H2P' desc, grupo, nome`;

export type NovoRegisto = Horas & {
  data: string; tipo: string; obra_id: string | null; colaborador_id: string | null; trabalhador_id: string | null;
  estadia: boolean; obs: string | null;
};

export async function criarRegisto(eu: Quem, r: NovoRegisto) {
  await sql.begin(async (tx) => {
    if (r.obra_id && !podeTodos(eu, "horas", "criar")) {
      // Com âmbito "próprio": só nas obras em que é diretor de obra ou encarregado.
      const [o] = await tx<{ ok: boolean }[]>`
        select (diretor_obra_id = ${eu.colaborador.id} or encarregado_id = ${eu.colaborador.id}) as ok from obras where id = ${r.obra_id}`;
      if (!o?.ok) throw new ErroApp("Só pode lançar horas nas obras em que é diretor de obra ou encarregado.");
    }
    if (r.obra_id) {
      const [o] = await tx<{ estado: string }[]>`select estado from obras where id = ${r.obra_id}`;
      if (!o) throw new ErroApp("Obra não encontrada.");
      if (o.estado === "fechada") throw new ErroApp("A obra está fechada: já não aceita horas.");
    }
    let custoHora: number | null = null;
    if (r.colaborador_id) {
      const [c] = await tx<{ custo_hora: number | null }[]>`select custo_hora::float8 as custo_hora from colaboradores where id = ${r.colaborador_id} and ativo`;
      if (!c) throw new ErroApp("Colaborador inválido.");
      custoHora = c.custo_hora;
    } else {
      const [w] = await tx<{ custo_hora: number | null }[]>`
        select coalesce(w.custo_hora, e.custo_hora)::float8 as custo_hora from trabalhadores w join empresas e on e.id = w.empresa_id
         where w.id = ${r.trabalhador_id} and w.ativo`;
      if (!w) throw new ErroApp("Trabalhador inválido.");
      custoHora = w.custo_hora;
    }
    const custo = r.tipo === "obra" ? custoHoras(r, custoHora, await lerFatores()) : null;
    await tx`insert into registos_horas ${tx({ ...r, custo_hora: custoHora, custo, criado_por: eu.colaborador.id })}`;
  });
}

export async function apagarRegisto(eu: Quem, id: string) {
  const [r] = await sql<{ criado_por: string | null; obra_estado: string | null }[]>`
    select r.criado_por, o.estado as obra_estado from registos_horas r left join obras o on o.id = r.obra_id where r.id = ${id}`;
  if (!r) throw new ErroApp("Registo não encontrado.");
  if (!pode(eu, "horas", "editar", r.criado_por)) throw new ErroApp("Só pode apagar os registos que lançou.");
  if (r.obra_estado === "fechada") throw new ErroApp("A obra está fechada: os registos já não se alteram.");
  await sql`delete from registos_horas where id = ${id}`;
}

/** Acréscimos em uso (os de origem para algum campo que falte na tabela). */
export async function lerFatores(): Promise<Fatores> {
  const r = await sql<{ campo: string; fator: number }[]>`select campo, fator::float8 as fator from fatores_horas`;
  const f = { ...FATORES_PADRAO };
  for (const x of r) if (x.campo in f) f[x.campo as CampoHoras] = x.fator;
  return f;
}

export async function guardarFatoresBD(f: Fatores, por: string) {
  await sql.begin(async (tx) => {
    for (const c of CAMPOS_HORAS) {
      await tx`insert into fatores_horas (campo, fator, atualizado_em, atualizado_por) values (${c.campo}, ${f[c.campo]}, now(), ${por})
               on conflict (campo) do update set fator = excluded.fator, atualizado_em = now(), atualizado_por = excluded.atualizado_por`;
    }
  });
}
