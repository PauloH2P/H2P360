import "server-only";
import { pode, podeTodos, type Quem } from "@/lib/permissoes";
import { sql } from "@/lib/db";
import { CAMPOS_HORAS, FATORES_PADRAO, custoHoras, type CampoHoras, type Fatores, type Horas } from "@/lib/obras";
import { ErroApp } from "./erros";
import type { TransactionSql } from "postgres";

export type Registo = Horas & {
  id: string; data: string; tipo: string; obra_id: string | null; obra: string | null;
  colaborador_id: string; pessoa: string; empresa: string | null;
  estadia: boolean; obs: string | null; custo: number | null; criado_por: string | null;
};

/** Registos de um mês. Com âmbito "próprio": os que a pessoa lançou e os seus. */
export async function listarRegistos(q: Quem, f: { mes: string; obraId?: string; colaboradorId?: string }) {
  const todos = podeTodos(q, "horas", "ver");
  const eu = q.colaborador.id;
  const inicio = `${f.mes}-01`;
  return sql<Registo[]>`
    select r.id, r.data, r.tipo, r.obra_id, o.codigo as obra, r.colaborador_id,
           c.nome as pessoa, case when e.e_propria then null else e.nome end as empresa, r.h_normal::float8 as h_normal, r.h_extra::float8 as h_extra, r.h_noturna::float8 as h_noturna,
           r.h_sab::float8 as h_sab, r.h_sab_extra::float8 as h_sab_extra, r.h_sab_noturna::float8 as h_sab_noturna,
           r.h_dom::float8 as h_dom, r.h_dom_extra::float8 as h_dom_extra, r.h_dom_noturna::float8 as h_dom_noturna,
           r.estadia, r.obs, r.custo::float8 as custo, r.criado_por
      from registos_horas r
      left join obras o on o.id = r.obra_id
      join colaboradores c on c.id = r.colaborador_id
      join empresas e on e.id = c.empresa_id
     where r.data >= ${inicio}::date and r.data < (${inicio}::date + interval '1 month')
       ${f.obraId ? sql`and r.obra_id = ${f.obraId}` : sql``}
       ${f.colaboradorId ? sql`and r.colaborador_id = ${f.colaboradorId}` : sql``}
       ${todos ? sql`` : sql`and (r.criado_por = ${eu} or r.colaborador_id = ${eu})`}
     order by pessoa, r.data`;
}

/**
 * Trabalhadores a quem a pessoa pode lançar horas, com as obras em que estão atribuídos.
 * Horas "a todos": todos os ativos. Âmbito "próprio": a própria pessoa e os trabalhadores das obras
 * em que é diretor de obra ou encarregado.
 */
export const pessoasParaHoras = (q: Quem) => {
  const todos = podeTodos(q, "horas", "criar");
  const eu = q.colaborador.id;
  return sql<{ valor: string; nome: string; grupo: string; obras: string[] }[]>`
    select c.id as valor, c.nome, case when e.e_propria then 'H2P' else e.nome end as grupo,
           coalesce((select array_agg(ot.obra_id::text) from obra_trabalhadores ot where ot.colaborador_id = c.id), '{}') as obras
      from colaboradores c join empresas e on e.id = c.empresa_id
     where c.ativo and (e.e_propria or e.ativa)
       ${todos ? sql`` : sql`and (c.id = ${eu} or exists (
         select 1 from obra_trabalhadores ot join obras o on o.id = ot.obra_id
          where ot.colaborador_id = c.id and (o.diretor_obra_id = ${eu} or o.encarregado_id = ${eu})))`}
     order by e.e_propria desc, e.nome, c.nome`;
};

/** Trabalhadores atribuídos a uma obra, para a folha diária. */
export const trabalhadoresParaFolha = (obraId: string) => sql<{ id: string; nome: string; grupo: string }[]>`
  select c.id, c.nome, case when e.e_propria then 'H2P' else e.nome end as grupo
    from obra_trabalhadores ot join colaboradores c on c.id = ot.colaborador_id join empresas e on e.id = c.empresa_id
   where ot.obra_id = ${obraId} and c.ativo
   order by e.e_propria desc, e.nome, c.nome`;

export type NovoRegisto = Horas & {
  data: string; tipo: string; obra_id: string | null; colaborador_id: string;
  estadia: boolean; obs: string | null;
};

type Obra = { id: string; estado: string; diretor_obra_id: string | null; encarregado_id: string | null };

/**
 * Regras de quem lança o quê:
 *  - horas.criar "todos": qualquer trabalhador, em qualquer obra aberta;
 *  - âmbito "próprio": nas obras em que é diretor de obra ou encarregado, para os trabalhadores da obra;
 *    para si próprio, também nas obras a que está atribuído; férias, faltas, etc. só para si.
 * Um trabalhador de subempreiteiro tem de estar atribuído à obra; um da H2P fica atribuído ao lançar.
 */
async function lancarUm(tx: TransactionSql, eu: Quem, r: NovoRegisto, fatores: Fatores, obra: Obra | null) {
  const todos = podeTodos(eu, "horas", "criar");
  const euId = eu.colaborador.id;
  const [c] = await tx<{ custo_hora: number | null; propria: boolean; nome: string; na_obra: boolean }[]>`
    select coalesce(c.custo_hora, e.custo_hora)::float8 as custo_hora, e.e_propria as propria, c.nome,
           ${obra ? tx`exists (select 1 from obra_trabalhadores ot where ot.obra_id = ${obra.id} and ot.colaborador_id = c.id)` : tx`false`} as na_obra
      from colaboradores c join empresas e on e.id = c.empresa_id
     where c.id = ${r.colaborador_id} and c.ativo`;
  if (!c) throw new ErroApp("Trabalhador inválido.");
  if (!todos) {
    const chefe = obra && (obra.diretor_obra_id === euId || obra.encarregado_id === euId);
    const proprio = r.colaborador_id === euId;
    if (!obra && !proprio) throw new ErroApp("Só pode registar férias, faltas e afins de si próprio.");
    if (obra && !chefe && !(proprio && c.na_obra)) {
      throw new ErroApp(proprio ? "Só pode lançar horas nas obras a que está atribuído."
        : "Só pode lançar horas de outros nas obras em que é diretor de obra ou encarregado.");
    }
  }
  if (obra && !c.na_obra) {
    if (!c.propria) throw new ErroApp(`${c.nome} não está atribuído a esta obra. Atribua-o na ficha da obra.`);
    await tx`insert into obra_trabalhadores (obra_id, colaborador_id, criado_por) values (${obra.id}, ${r.colaborador_id}, ${euId})
             on conflict do nothing`;
  }
  const [dup] = await tx<{ id: string; criado_por: string | null; custo_hora: number | null }[]>`
    select id, criado_por, custo_hora::float8 as custo_hora from registos_horas where data = ${r.data} and colaborador_id = ${r.colaborador_id}
       and ${obra ? tx`obra_id = ${obra.id}` : tx`obra_id is null`} for update`;
  if (dup) {
    if (!pode(eu, "horas", "editar", dup.criado_por)) {
      throw new ErroApp(`${c.nome} já tem ${obra ? "horas nesse dia nesta obra" : "um registo nesse dia"}, lançadas por outra pessoa.`);
    }
    // Altera o que lá estava: mantém o valor/hora do lançamento e, sem observações novas, as que já tinha.
    const { obs, ...resto } = r;
    const custoHora = dup.custo_hora ?? c.custo_hora;
    await tx`update registos_horas set ${tx({ ...resto, ...(obs ? { obs } : {}), custo_hora: custoHora, custo: r.tipo === "obra" ? custoHoras(r, custoHora, fatores) : null })} where id = ${dup.id}`;
    return true;
  }
  const custo = r.tipo === "obra" ? custoHoras(r, c.custo_hora, fatores) : null;
  await tx`insert into registos_horas ${tx({ ...r, custo_hora: c.custo_hora, custo, criado_por: euId })}`;
  return false;
}

async function obraAberta(tx: TransactionSql, id: string | null): Promise<Obra | null> {
  if (!id) return null;
  const [o] = await tx<Obra[]>`select id, estado, diretor_obra_id, encarregado_id from obras where id = ${id}`;
  if (!o) throw new ErroApp("Obra não encontrada.");
  if (o.estado === "fechada") throw new ErroApp("A obra está fechada: já não aceita horas.");
  return o;
}

/** Lança o registo, ou altera o que já exista nesse dia. Devolve true se alterou. */
export async function gravarRegisto(eu: Quem, r: NovoRegisto): Promise<boolean> {
  const fatores = await lerFatores();
  return sql.begin(async (tx) => lancarUm(tx, eu, r, fatores, await obraAberta(tx, r.obra_id)));
}

/** Folha diária da obra: as horas de vários trabalhadores no mesmo dia, tudo ou nada. `apagar`: quem tinha horas e ficou a zero. */
export async function gravarFolhaObra(eu: Quem, obraId: string, data: string, regs: NovoRegisto[], apagar: string[]) {
  const fatores = await lerFatores();
  return sql.begin(async (tx) => {
    const obra = await obraAberta(tx, obraId);
    let alterados = 0;
    for (const r of regs) if (await lancarUm(tx, eu, { ...r, obra_id: obraId, tipo: "obra" }, fatores, obra)) alterados++;
    for (const id of apagar) {
      const [r] = await tx<{ id: string; criado_por: string | null }[]>`
        select id, criado_por from registos_horas where obra_id = ${obraId} and data = ${data} and colaborador_id = ${id} for update`;
      if (!r) continue;
      if (!pode(eu, "horas", "editar", r.criado_por)) throw new ErroApp("Só pode apagar os registos que lançou.");
      await tx`delete from registos_horas where id = ${r.id}`;
    }
    return alterados;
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
