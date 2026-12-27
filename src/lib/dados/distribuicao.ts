import "server-only";
import type { TransactionSql } from "postgres";
import { sql } from "@/lib/db";
import type { Quem } from "@/lib/permissoes";
import type { Alocacao } from "@/lib/distribuicao";
import { podeNaObra } from "./obras";
import { ErroApp } from "./erros";

export const listarAlocacoes = (de: string, ate: string) => sql<Alocacao[]>`
  select id, data, obra_id, colaborador_id from distribuicao_obras where data between ${de} and ${ate} order by data, criado_em`;

export type ObraDistribuicao = { id: string; codigo: string; nome: string; estado: string; diretor_obra_id: string | null; encarregado_id: string | null };
/** Obras em curso e em preparação, mais as que têm gente distribuída no período (para o histórico não desaparecer). */
export const obrasDistribuicao = (de: string, ate: string) => sql<ObraDistribuicao[]>`
  select id, codigo, nome, estado, diretor_obra_id, encarregado_id from obras o
   where estado in ('em_curso', 'em_preparacao')
      or exists (select 1 from distribuicao_obras d where d.obra_id = o.id and d.data between ${de} and ${ate})
   order by codigo`;

export type PessoaDistribuicao = { id: string; nome: string; categoria: string | null; empresa: string; propria: boolean; ativo: boolean };
/** Funcionários ativos por empresa (a H2P primeiro), mais os inativos que ainda aparecem no período. */
export const pessoasDistribuicao = (de: string, ate: string) => sql<PessoaDistribuicao[]>`
  select c.id, c.nome, c.categoria, e.nome as empresa, e.e_propria as propria, (c.ativo and (e.e_propria or e.ativa)) as ativo
    from colaboradores c join empresas e on e.id = c.empresa_id
   where (c.ativo and (e.e_propria or e.ativa))
      or exists (select 1 from distribuicao_obras d where d.colaborador_id = c.id and d.data between ${de} and ${ate})
   order by e.e_propria desc, e.nome, c.nome`;

type Obra = { id: string; codigo: string; estado: string; diretor_obra_id: string | null; encarregado_id: string | null };

async function obraParaDistribuir(tx: TransactionSql, eu: Quem, id: string): Promise<Obra> {
  const [o] = await tx<Obra[]>`select id, codigo, estado, diretor_obra_id, encarregado_id from obras where id = ${id}`;
  if (!o || !podeNaObra(eu, o, "editar")) throw new ErroApp("Sem permissão nesta obra.");
  if (!["em_curso", "em_preparacao"].includes(o.estado)) throw new ErroApp(`A obra ${o.codigo} já não está ativa.`);
  return o;
}

/** A pessoa tem de estar na obra: a da H2P entra sozinha; a de um subempreiteiro só se a empresa estiver atribuída à obra. */
async function juntarAObra(tx: TransactionSql, eu: Quem, obra: Obra, colaboradorId: string) {
  const [c] = await tx<{ empresa: string; pode: boolean }[]>`
    select e.nome as empresa, (e.e_propria or exists (select 1 from obra_empresas oe where oe.obra_id = ${obra.id} and oe.empresa_id = e.id)) as pode
      from colaboradores c join empresas e on e.id = c.empresa_id where c.id = ${colaboradorId} and c.ativo and (e.e_propria or e.ativa)`;
  if (!c) throw new ErroApp("Funcionário inválido ou inativo.");
  if (!c.pode) throw new ErroApp(`A empresa ${c.empresa} não está atribuída à obra ${obra.codigo}. Junte-a primeiro na ficha da obra.`);
  await tx`insert into obra_trabalhadores (obra_id, colaborador_id, criado_por) values (${obra.id}, ${colaboradorId}, ${eu.colaborador.id}) on conflict do nothing`;
}

export async function alocarBD(eu: Quem, obraId: string, colaboradorId: string, dias: string[]) {
  await sql.begin(async (tx) => {
    const obra = await obraParaDistribuir(tx, eu, obraId);
    await juntarAObra(tx, eu, obra, colaboradorId);
    await tx`insert into distribuicao_obras ${tx(dias.map((data) => ({ data, obra_id: obraId, colaborador_id: colaboradorId, criado_por: eu.colaborador.id })))}
             on conflict do nothing`;
  });
}

async function alocacoesEditaveis(tx: TransactionSql, eu: Quem, ids: string[]) {
  const r = await tx<(Alocacao & { diretor_obra_id: string | null; encarregado_id: string | null })[]>`
    select d.id, d.data, d.obra_id, d.colaborador_id, o.diretor_obra_id, o.encarregado_id
      from distribuicao_obras d join obras o on o.id = d.obra_id where d.id in ${tx(ids)} for update of d`;
  if (r.length !== new Set(ids).size) throw new ErroApp("A distribuição mudou entretanto. Atualize a página.");
  if (!r.every((x) => podeNaObra(eu, x, "editar"))) throw new ErroApp("Sem permissão nesta obra.");
  return r;
}

/** Leva alocações para outra obra e/ou outros dias (desvio em dias). O que já lá estiver não se repete. */
export async function moverBD(eu: Quem, ids: string[], obraId: string, desvio: number) {
  await sql.begin(async (tx) => {
    const as = await alocacoesEditaveis(tx, eu, ids);
    const obra = await obraParaDistribuir(tx, eu, obraId);
    for (const c of new Set(as.map((a) => a.colaborador_id))) await juntarAObra(tx, eu, obra, c);
    await tx`delete from distribuicao_obras where id in ${tx(ids)}`;
    for (const a of as) {
      await tx`insert into distribuicao_obras (data, obra_id, colaborador_id, criado_por)
               values (${a.data}::date + ${desvio}::int, ${obraId}, ${a.colaborador_id}, ${eu.colaborador.id}) on conflict do nothing`;
    }
  });
}

export async function retirarBD(eu: Quem, ids: string[]) {
  await sql.begin(async (tx) => {
    await alocacoesEditaveis(tx, eu, ids);
    await tx`delete from distribuicao_obras where id in ${tx(ids)}`;
  });
}
