import "server-only";
import { sql } from "@/lib/db";
import { valorComTM } from "./trabalhos-mais";

export type Auto = {
  id: string; obra_id: string; obra: string; obra_nome: string; numero: number; mes: string; valor_enviado: number; data_envio: string | null;
  valor_aprovado: number | null; data_aprovacao: string | null; n_fatura: string | null; notas: string | null;
};

export const listarAutos = (f: { ano?: number; obraId?: string }) => sql<Auto[]>`
  select a.id, a.obra_id, o.codigo as obra, o.nome as obra_nome, a.numero, to_char(a.mes, 'YYYY-MM') as mes, a.valor_enviado::float8 as valor_enviado, a.data_envio,
         a.valor_aprovado::float8 as valor_aprovado, a.data_aprovacao, a.n_fatura, a.notas
    from autos a join obras o on o.id = a.obra_id
   where true ${f.ano ? sql`and extract(year from a.mes) = ${f.ano}` : sql``} ${f.obraId ? sql`and a.obra_id = ${f.obraId}` : sql``}
   order by a.mes desc, o.codigo, a.numero desc`;

export type DadosAuto = {
  obra_id: string; numero: number; mes: string; valor_enviado: number; data_envio: string | null; valor_aprovado: number | null;
  data_aprovacao: string | null; n_fatura: string | null; notas: string | null;
};
export async function guardarAutoBD(id: string | null, d: DadosAuto, por: string) {
  if (id) await sql`update autos set ${sql(d)} where id = ${id}`;
  else await sql`insert into autos ${sql({ ...d, criado_por: por })}`;
}
export const apagarAutoBD = (id: string) => sql`delete from autos where id = ${id}`;

/** Aprovado por obra e o que falta face ao valor adjudicado. */
export const faturadoPorObra = () => sql<{ id: string; codigo: string; nome: string; adjudicado: number | null; enviado: number; aprovado: number }[]>`
  select o.id, o.codigo, o.nome, ${valorComTM()}::float8 as adjudicado, sum(a.valor_enviado)::float8 as enviado, coalesce(sum(a.valor_aprovado), 0)::float8 as aprovado
    from obras o join autos a on a.obra_id = o.id group by o.id order by o.codigo desc`;

export type LinhaAnalise = {
  periodo: string; autos_enviados: number; autos_aprovados: number; encomendas: number; faturas_compra: number; mapas_seco: number; mapas_compra: number;
};

/**
 * Totais por mês (de um ano) ou por ano. Encomendas e faturas de compra: documentos fechados, pela data do documento.
 * Mapas: adjudicados, pela data da adjudicação, mais o histórico do COMPRAS que tem data. Autos: pelo mês do auto.
 */
export function analise(porAno: boolean, ano: number, obraId?: string) {
  const fmt = porAno ? "YYYY" : "YYYY-MM";
  const obra = obraId ? sql`and obra_id = ${obraId}` : sql``;
  const doAno = porAno ? sql`` : sql`where extract(year from data) = ${ano}`;
  return sql<LinhaAnalise[]>`
    select to_char(data, ${fmt}) as periodo, sum(ae)::float8 as autos_enviados, sum(aa)::float8 as autos_aprovados, sum(en)::float8 as encomendas,
           sum(fc)::float8 as faturas_compra, sum(ms)::float8 as mapas_seco, sum(mc)::float8 as mapas_compra
      from (
        select mes as data, valor_enviado as ae, coalesce(valor_aprovado, 0) as aa, 0::numeric as en, 0::numeric as fc, 0::numeric as ms, 0::numeric as mc from autos where true ${obra}
        union all
        select d.data, 0, 0, case when c.natureza = 'encomenda' then t.total_liquido else 0 end, case when c.natureza = 'fatura' then t.total_liquido else 0 end, 0, 0
          from documentos d join conf_documentos c on c.id = d.tipo_documento_id join documentos_totais t on t.documento_id = d.id
         where d.estado = 'fechado' and c.natureza in ('encomenda', 'fatura') ${obraId ? sql`and d.obra_id = ${obraId}` : sql``}
        union all
        select m.data_adjudicacao, 0, 0, 0, 0, t.seco, m.valor_compra from mapas m join mapas_totais t on t.mapa_id = m.id
         where m.proposta_id is not null ${obraId ? sql`and m.obra_id = ${obraId}` : sql``}
        union all
        select h.data, 0, 0, 0, 0, coalesce(h.seco, 0), h.compra from compras_historico h
         where h.compra is not null and h.data is not null and not h.anulado ${obraId ? sql`and h.obra_id = ${obraId}` : sql``}
      ) x ${doAno}
     group by 1 order by 1`;
}
