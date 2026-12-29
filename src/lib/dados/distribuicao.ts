import "server-only";
import type { TransactionSql } from "postgres";
import { sql } from "@/lib/db";
import type { Quem } from "@/lib/permissoes";
import type { Alocacao } from "@/lib/distribuicao";
import { podeNaObra } from "./obras";
import { ErroApp } from "./erros";

export const listarAlocacoes = (de: string, ate: string) => sql<Alocacao[]>`
  select id, data, obra_id, colaborador_id, empresa_id from distribuicao_obras where data between ${de} and ${ate} order by data, criado_em`;

export type ObraDistribuicao = { id: string; codigo: string; nome: string; estado: string; diretor_obra_id: string | null; encarregado_id: string | null };
/** Obras em curso e em preparação, mais as que têm gente distribuída no período (para o histórico não desaparecer). */
export const obrasDistribuicao = (de: string, ate: string) => sql<ObraDistribuicao[]>`
  select id, codigo, nome, estado, diretor_obra_id, encarregado_id from obras o
   where estado in ('em_curso', 'em_preparacao')
      or exists (select 1 from distribuicao_obras d where d.obra_id = o.id and d.data between ${de} and ${ate})
   order by codigo`;

export type PessoaDistribuicao = { id: string; nome: string; categoria: string | null; empresa_id: string; ativo: boolean };
/** Funcionários ativos, mais os inativos que ainda aparecem no período. */
export const pessoasDistribuicao = (de: string, ate: string) => sql<PessoaDistribuicao[]>`
  select c.id, c.nome, c.categoria, c.empresa_id, (c.ativo and (e.e_propria or e.ativa)) as ativo
    from colaboradores c join empresas e on e.id = c.empresa_id
   where (c.ativo and (e.e_propria or e.ativa))
      or exists (select 1 from distribuicao_obras d where d.colaborador_id = c.id and d.data between ${de} and ${ate})
   order by c.nome`;

export type EmpresaDistribuicao = { id: string; nome: string; propria: boolean; ativa: boolean };
/** A H2P primeiro e os subempreiteiros ativos, mesmo sem funcionários registados, mais as empresas que aparecem no período. */
export const empresasDistribuicao = (de: string, ate: string) => sql<EmpresaDistribuicao[]>`
  select e.id, e.nome, e.e_propria as propria, (e.e_propria or e.ativa) as ativa from empresas e
   where e.e_propria or (e.ativa and (e.e_subempreiteiro or exists (select 1 from colaboradores c where c.empresa_id = e.id and c.ativo)))
      or exists (select 1 from distribuicao_obras d left join colaboradores c on c.id = d.colaborador_id
                  where coalesce(d.empresa_id, c.empresa_id) = e.id and d.data between ${de} and ${ate})
   order by e.e_propria desc, e.nome`;

type Obra = { id: string; codigo: string; estado: string; diretor_obra_id: string | null; encarregado_id: string | null };

async function obraParaDistribuir(tx: TransactionSql, eu: Quem, id: string): Promise<Obra> {
  const [o] = await tx<Obra[]>`select id, codigo, estado, diretor_obra_id, encarregado_id from obras where id = ${id}`;
  if (!o || !podeNaObra(eu, o, "editar", "distribuicao")) throw new ErroApp("Sem permissão nesta obra.");
  if (!["em_curso", "em_preparacao"].includes(o.estado)) throw new ErroApp(`A obra ${o.codigo} já não está ativa.`);
  return o;
}

/** A pessoa tem de estar na obra: a da H2P entra sozinha; a de um subempreiteiro só se a empresa estiver atribuída à obra. */
async function juntarAObra(tx: TransactionSql, eu: Quem, obra: Obra, colaboradorId: string) {
  const [c] = await tx<{ empresa: string; pode: boolean }[]>`
    select e.nome as empresa, (e.e_propria or exists (select 1 from obra_empresas oe where oe.obra_id = ${obra.id} and oe.empresa_id = e.id)) as pode
      from colaboradores c join empresas e on e.id = c.empresa_id where c.id = ${colaboradorId} and c.ativo and (e.e_propria or e.ativa)`;
  if (!c) throw new ErroApp("Funcionário inválido ou inativo.");
  if (!c.pode) throw new ErroApp(`A empresa ${c.empresa} não está atribuída à obra ${obra.codigo}. Arraste primeiro a empresa para a obra, ou atribua-a em QAS, Empresas.`);
  await tx`insert into obra_trabalhadores (obra_id, colaborador_id, criado_por) values (${obra.id}, ${colaboradorId}, ${eu.colaborador.id}) on conflict do nothing`;
}

/** Pôr a empresa inteira numa obra atribui-a à obra (a H2P não precisa). */
async function juntarEmpresa(tx: TransactionSql, obra: Obra, empresaId: string) {
  const [e] = await tx<{ propria: boolean }[]>`select e_propria as propria from empresas where id = ${empresaId} and (e_propria or (ativa and
    (e_subempreiteiro or exists (select 1 from colaboradores c where c.empresa_id = empresas.id and c.ativo))))`;
  if (!e) throw new ErroApp("Empresa inválida ou inativa.");
  if (!e.propria) await tx`insert into obra_empresas (obra_id, empresa_id) values (${obra.id}, ${empresaId}) on conflict do nothing`;
}

/** Põe funcionários e empresas numa obra, nos mesmos dias: tudo ou nada. As empresas vão primeiro, para os seus funcionários poderem entrar. */
export async function alocarBD(eu: Quem, obraId: string, pessoas: string[], empresas: string[], dias: string[]) {
  await sql.begin(async (tx) => {
    const obra = await obraParaDistribuir(tx, eu, obraId);
    for (const e of empresas) await juntarEmpresa(tx, obra, e);
    for (const p of pessoas) await juntarAObra(tx, eu, obra, p);
    const quem = [...empresas.map((e) => ({ empresa_id: e, colaborador_id: null })), ...pessoas.map((p) => ({ empresa_id: null, colaborador_id: p }))];
    await tx`insert into distribuicao_obras ${tx(dias.flatMap((data) => quem.map((q) => ({ data, obra_id: obraId, ...q, criado_por: eu.colaborador.id }))))}
             on conflict do nothing`;
  });
}

async function alocacoesEditaveis(tx: TransactionSql, eu: Quem, ids: string[]) {
  const r = await tx<(Alocacao & { diretor_obra_id: string | null; encarregado_id: string | null })[]>`
    select d.id, d.data, d.obra_id, d.colaborador_id, d.empresa_id, o.diretor_obra_id, o.encarregado_id
      from distribuicao_obras d join obras o on o.id = d.obra_id where d.id in ${tx(ids)} for update of d`;
  if (r.length !== new Set(ids).size) throw new ErroApp("A distribuição mudou entretanto. Atualize a página.");
  if (!r.every((x) => podeNaObra(eu, x, "editar", "distribuicao"))) throw new ErroApp("Sem permissão nesta obra.");
  return r;
}

/** Leva alocações para outra obra e/ou outros dias (desvio em dias). O que já lá estiver não se repete. */
export async function moverBD(eu: Quem, ids: string[], obraId: string, desvio: number) {
  await sql.begin(async (tx) => {
    const as = await alocacoesEditaveis(tx, eu, ids);
    const obra = await obraParaDistribuir(tx, eu, obraId);
    for (const e of new Set(as.map((a) => a.empresa_id))) if (e) await juntarEmpresa(tx, obra, e);
    for (const c of new Set(as.map((a) => a.colaborador_id))) if (c) await juntarAObra(tx, eu, obra, c);
    await tx`delete from distribuicao_obras where id in ${tx(ids)}`;
    for (const a of as) {
      await tx`insert into distribuicao_obras (data, obra_id, colaborador_id, empresa_id, criado_por)
               values (${a.data}::date + ${desvio}::int, ${obraId}, ${a.colaborador_id}, ${a.empresa_id}, ${eu.colaborador.id}) on conflict do nothing`;
    }
  });
}

export async function retirarBD(eu: Quem, ids: string[]) {
  await sql.begin(async (tx) => {
    await alocacoesEditaveis(tx, eu, ids);
    await tx`delete from distribuicao_obras where id in ${tx(ids)}`;
  });
}
