import "server-only";
import { sql } from "@/lib/db";
import { type FuncionarioAuto, type LinhaAuto } from "@/lib/autos-horas";
import type { DadosExcelAuto } from "@/lib/excel-auto";
import { dataPt } from "@/lib/tipos";
import { eUuid } from "./colaboradores";
import { ErroApp } from "./erros";

export type AutoHoras = {
  id: string; obra_id: string; obra: string; obra_nome: string; empresa_id: string; empresa: string; inicio: string; fim: string;
  horas: number; valor: number; n_funcionarios: number; horas_original: number | null; valor_original: number | null; observacoes: string | null;
  original_nome: string | null; original_link: string | null; excel_link: string | null; excel_em: string | null; excel_erro: string | null;
  validado_em: string | null; validado_por: string | null;
};

export function listarAutos(f: { id?: string; obraId?: string; empresaId?: string; ano?: string } = {}) {
  return sql<AutoHoras[]>`
    select a.id, a.obra_id, o.codigo as obra, o.nome as obra_nome, a.empresa_id, e.nome as empresa, a.inicio, a.fim,
           coalesce(l.horas, 0)::float8 as horas, coalesce(l.valor, 0)::float8 as valor, coalesce(l.n, 0)::int as n_funcionarios,
           a.horas_original::float8 as horas_original, a.valor_original::float8 as valor_original, a.observacoes,
           a.original_nome, a.original_link, a.excel_link, a.excel_em, a.excel_erro, a.validado_em, v.nome as validado_por
      from autos_horas a
      join obras o on o.id = a.obra_id
      join empresas e on e.id = a.empresa_id
      left join colaboradores v on v.id = a.validado_por
      left join lateral (select sum(horas) as horas, sum(round(horas * valor_hora, 2)) as valor, count(distinct funcionario) as n
                           from autos_horas_linhas where auto_id = a.id) l on true
     where true
       ${f.id ? sql`and a.id = ${f.id}` : sql``}
       ${f.obraId ? sql`and a.obra_id = ${f.obraId}` : sql``}
       ${f.empresaId ? sql`and a.empresa_id = ${f.empresaId}` : sql``}
       ${f.ano ? sql`and (extract(year from a.inicio) = ${f.ano}::int or extract(year from a.fim) = ${f.ano}::int)` : sql``}
     order by a.fim desc, o.codigo desc, e.nome limit 1000`;
}
export const obterAuto = async (id: string) => (eUuid(id) ? (await listarAutos({ id }))[0] ?? null : null);

export const linhasAuto = (id: string) => sql<(LinhaAuto & { colaborador_id: string | null })[]>`
  select data, funcionario, colaborador_id, horas::float8 as horas, valor_hora::float8 as valor_hora
    from autos_horas_linhas where auto_id = ${id} order by data, ordem`;

export async function autoParaExcel(id: string): Promise<DadosExcelAuto> {
  const [a, linhas] = await Promise.all([obterAuto(id), linhasAuto(id)]);
  if (!a) throw new ErroApp("Auto não encontrado.");
  return { ...a, linhas, validado: a.validado_em ? `${a.validado_por ?? ""}, ${dataPt(a.validado_em)}`.replace(/^, /, "") : null };
}

/** Linhas do auto → grelha funcionários × dias, para alterar. */
export function funcionariosDe(linhas: readonly (LinhaAuto & { colaborador_id: string | null })[]): FuncionarioAuto[] {
  const m = new Map<string, FuncionarioAuto>();
  for (const l of linhas) {
    const f = m.get(l.funcionario) ?? { nome: l.funcionario, colaborador_id: l.colaborador_id, valor_hora: l.valor_hora, horas: {} };
    f.horas[l.data] = l.horas;
    m.set(l.funcionario, f);
  }
  return [...m.values()];
}

/** Trabalhadores da empresa e o valor/hora de cada um: o da ficha, o da empresa, ou o último usado num auto. */
export const trabalhadoresParaAuto = (empresaId: string) => sql<{ id: string; nome: string; valor_hora: number | null }[]>`
  select c.id, c.nome, coalesce(c.custo_hora, e.custo_hora)::float8 as valor_hora
    from colaboradores c join empresas e on e.id = c.empresa_id where e.id = ${empresaId} order by c.ativo desc, c.nome`;
export const ultimosValores = (empresaId: string) => sql<{ funcionario: string; valor_hora: number }[]>`
  select distinct on (l.funcionario) l.funcionario, l.valor_hora::float8 as valor_hora
    from autos_horas_linhas l join autos_horas a on a.id = l.auto_id where a.empresa_id = ${empresaId} order by l.funcionario, l.data desc`;

/** Horas já lançadas em Registo de Horas pelos trabalhadores da empresa nesta obra. */
export const horasLancadas = (obraId: string, empresaId: string, inicio: string, fim: string) => sql<{ data: string; colaborador_id: string; nome: string; horas: number; valor_hora: number | null }[]>`
  select r.data, c.id as colaborador_id, c.nome, r.custo_hora::float8 as valor_hora,
         (r.h_normal + r.h_extra + r.h_noturna + r.h_sab + r.h_sab_extra + r.h_sab_noturna + r.h_dom + r.h_dom_extra + r.h_dom_noturna)::float8 as horas
    from registos_horas r join colaboradores c on c.id = r.colaborador_id
   where r.tipo = 'obra' and r.obra_id = ${obraId} and c.empresa_id = ${empresaId} and r.data between ${inicio} and ${fim} order by c.nome, r.data`;

export type DadosAuto = {
  obra_id: string; empresa_id: string; inicio: string; fim: string; horas_original: number | null; valor_original: number | null; observacoes: string | null;
};
export type LinhaGravar = LinhaAuto & { colaborador_id: string | null; ordem: number };

/** Cria ou altera um auto (enquanto não estiver validado). Devolve o id. */
export async function guardarAutoHorasBD(id: string | null, d: DadosAuto, linhas: LinhaGravar[], por: string): Promise<string> {
  return sql.begin(async (tx) => {
    const [e] = await tx<{ e_subempreiteiro: boolean }[]>`select e_subempreiteiro from empresas where id = ${d.empresa_id}`;
    if (!e?.e_subempreiteiro) throw new ErroApp("Escolha um subempreiteiro.");
    // Dois pedidos ao mesmo tempo para o mesmo subempreiteiro esperam um pelo outro, para a verificação seguinte valer.
    await tx`select pg_advisory_xact_lock(hashtext(${`auto:${d.obra_id}:${d.empresa_id}`}))`;
    let auto = id;
    if (auto) {
      const [a] = await tx<{ validado_em: string | null }[]>`select validado_em from autos_horas where id = ${auto} for update`;
      if (!a) throw new ErroApp("Auto não encontrado.");
      if (a.validado_em) throw new ErroApp("O auto está validado. Reabra-o para o alterar.");
      await tx`update autos_horas set ${tx(d)} where id = ${auto}`;
      await tx`delete from autos_horas_linhas where auto_id = ${auto}`;
    } else {
      [{ id: auto }] = await tx<{ id: string }[]>`insert into autos_horas ${tx({ ...d, criado_por: por })} returning id`;
    }
    // As mesmas horas não podem ser pagas duas vezes.
    const [rep] = await tx<{ data: string; funcionario: string }[]>`
      select l.data, l.funcionario from autos_horas_linhas l join autos_horas a on a.id = l.auto_id
        join unnest(${linhas.map((l) => l.data)}::text[], ${linhas.map((l) => l.funcionario)}::text[]) n(data, funcionario)
          on n.data::date = l.data and lower(n.funcionario) = lower(l.funcionario)
       where a.obra_id = ${d.obra_id} and a.empresa_id = ${d.empresa_id} and a.id <> ${auto} order by l.data limit 1`;
    if (rep) throw new ErroApp(`${rep.funcionario} já tem horas de ${dataPt(rep.data)} noutro auto desta obra.`);
    for (let i = 0; i < linhas.length; i += 500) await tx`insert into autos_horas_linhas ${tx(linhas.slice(i, i + 500).map((l) => ({ ...l, auto_id: auto })))}`;
    return auto;
  });
}

export const guardarOriginalBD = (id: string, nome: string, link: string) => sql`update autos_horas set original_nome = ${nome}, original_link = ${link} where id = ${id}`;

export async function validarAutoBD(id: string, por: string | null) {
  const r = await sql`update autos_horas set validado_em = ${por ? sql`now()` : null}, validado_por = ${por} where id = ${id} and (validado_em is null) = ${por !== null}`;
  if (!r.count) throw new ErroApp(por ? "O auto já está validado." : "O auto não está validado.");
}

export async function apagarAutoHorasBD(id: string) {
  const r = await sql`delete from autos_horas where id = ${id} and validado_em is null`;
  if (!r.count) throw new ErroApp("O auto está validado ou já não existe: não se apaga.");
}

