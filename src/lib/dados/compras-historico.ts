import "server-only";
import { sql } from "@/lib/db";
import { encontrarFornecedor, type LeituraHistorico } from "@/lib/compras-historico";
import type { Mapa } from "./mapas";

/** Linhas do antigo ficheiro COMPRAS, no formato da listagem de mapas. */
export function listarHistorico(f: { obraId?: string; estado?: string; q?: string } = {}) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql<(Mapa & { anulado: boolean })[]>`
    select h.id, h.obra_id, o.codigo as obra, o.nome as obra_nome, h.familia_codigo as familia, fa.nome as familia_nome, h.tipo, 0 as objetivo_pct, 0 as n_linhas,
           coalesce(h.venda, 0)::float8 as venda, coalesce(h.seco, 0)::float8 as seco, coalesce(h.objetivo, 0)::float8 as objetivo, 0 as n_propostas, 0 as n_recebidas,
           null as proposta_id, coalesce(fo.nome, h.fornecedor_texto) as fornecedor, h.compra::float8 as compra, h.data as data_adjudicacao, null as encomenda_id,
           h.observacoes, h.importado_em as criado_em, h.anulado
      from compras_historico h
      join obras o on o.id = h.obra_id
      join familias fa on fa.codigo = h.familia_codigo
      left join fornecedores fo on fo.id = h.fornecedor_id
     where true
       ${f.obraId ? sql`and h.obra_id = ${f.obraId}` : sql``}
       ${f.estado === "adjudicado" ? sql`and h.compra is not null and not h.anulado` : f.estado === "aberto" ? sql`and h.compra is null and not h.anulado` : sql``}
       ${q ? sql`and (o.codigo ilike ${q} or o.nome ilike ${q} or fa.nome ilike ${q} or fo.nome ilike ${q} or h.fornecedor_texto ilike ${q})` : sql``}
     order by o.codigo desc, h.linha`;
}

/** Substitui todo o histórico pelo conteúdo do ficheiro. Cria as obras e as famílias que faltam. */
export async function importarHistoricoBD(l: LeituraHistorico, por: string) {
  return sql.begin(async (tx) => {
    const obras = [...l.obras].map(([codigo, nome]) => ({ codigo, nome: nome.length < 2 ? codigo : nome.slice(0, 200) }));
    const novas = await tx`insert into obras ${tx(obras.map((o) => ({ ...o, notas: "Criada a partir do ficheiro COMPRAS.", criado_por: por })))} on conflict (codigo) do nothing`;
    // Nome da família: o mais usado no Excel. Só entra onde ainda não há nome (nome = código).
    const usos = new Map<string, Map<string, number>>();
    for (const x of l.linhas) { const u = usos.get(x.familia) ?? new Map<string, number>(); u.set(x.familia_nome, (u.get(x.familia_nome) ?? 0) + 1); usos.set(x.familia, u); }
    for (const [codigo, u] of usos) {
      const nome = [...u].sort((a, b) => b[1] - a[1])[0][0].slice(0, 100);
      await tx`insert into familias (codigo, nome) values (${codigo}, ${nome}) on conflict (codigo) do update set nome = excluded.nome where familias.nome = familias.codigo`;
    }
    const ids = new Map((await tx<{ id: string; codigo: string }[]>`select id, codigo from obras where codigo = any(${obras.map((o) => o.codigo)})`).map((o) => [o.codigo, o.id]));
    const fornecedores = await tx<{ id: string; nome: string }[]>`select id, nome from fornecedores`;
    const rows = l.linhas.map((x) => ({
      linha: x.linha, obra_id: ids.get(x.obra)!, familia_codigo: x.familia, tipo: x.tipo, venda: x.venda, seco: x.seco, objetivo: x.objetivo, compra: x.compra, data: x.data,
      fornecedor_id: encontrarFornecedor(x.fornecedor_texto, fornecedores), fornecedor_texto: x.fornecedor_texto, observacoes: x.observacoes, anulado: x.anulado, importado_por: por,
    }));
    await tx`delete from compras_historico`;
    for (let i = 0; i < rows.length; i += 500) await tx`insert into compras_historico ${tx(rows.slice(i, i + 500))}`;
    return { linhas: rows.length, obrasNovas: novas.count, comTexto: rows.filter((r) => r.fornecedor_texto).length, comFornecedor: rows.filter((r) => r.fornecedor_id).length };
  });
}
