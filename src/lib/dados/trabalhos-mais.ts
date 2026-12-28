import "server-only";
import { sql } from "@/lib/db";
import { ErroApp } from "./erros";

// Trabalhos a mais das obras (migração 0028). Os aprovados somam-se ao valor adjudicado.

/** Soma dos trabalhos a mais aprovados da obra "o" da consulta (null se não houver). */
export const trabalhosMais = () => sql`(select sum(tm.valor) from obra_trabalhos_mais tm where tm.obra_id = o.id and tm.estado = 'aprovado')`;
/** Valor adjudicado da obra "o" com os trabalhos a mais aprovados (null se não houver nenhum dos dois). */
export const valorComTM = () => sql`coalesce(o.valor_adjudicado + coalesce(${trabalhosMais()}, 0), ${trabalhosMais()})`;

export type TrabalhoMais = {
  id: string; numero: number; descricao: string; valor: number; data: string; estado: string; data_aprovacao: string | null; notas: string | null;
};
export const trabalhosMaisDaObra = (obraId: string) => sql<TrabalhoMais[]>`
  select id, numero, descricao, valor::float8 as valor, data, estado, data_aprovacao, notas from obra_trabalhos_mais where obra_id = ${obraId} order by numero`;

export type DadosTrabalhoMais = Omit<TrabalhoMais, "id" | "numero">;
export async function guardarTrabalhoMaisBD(obraId: string, id: string | null, d: DadosTrabalhoMais, por: string) {
  if (id) {
    const r = await sql`update obra_trabalhos_mais set ${sql(d)} where id = ${id} and obra_id = ${obraId}`;
    if (!r.count) throw new ErroApp("Trabalho a mais não encontrado.");
    return;
  }
  await sql.begin(async (tx) => {
    await tx`select 1 from obras where id = ${obraId} for update`;
    const [{ n }] = await tx<{ n: number }[]>`select coalesce(max(numero), 0)::int + 1 as n from obra_trabalhos_mais where obra_id = ${obraId}`;
    await tx`insert into obra_trabalhos_mais ${tx({ ...d, obra_id: obraId, numero: n, criado_por: por })}`;
  });
}

export async function apagarTrabalhoMaisBD(obraId: string, id: string) {
  const r = await sql`delete from obra_trabalhos_mais where id = ${id} and obra_id = ${obraId}`;
  if (!r.count) throw new ErroApp("Trabalho a mais não encontrado.");
}
