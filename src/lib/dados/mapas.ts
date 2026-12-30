import "server-only";
import { sql } from "@/lib/db";
import type { Quem } from "@/lib/permissoes";
import { seriePara } from "@/lib/documentos";
import type { LinhaMapaXls, TipoMapa } from "@/lib/fluxo";
import type { TipoFornecedor } from "@/lib/compras";
import { ErroApp } from "./erros";
import { eUuid } from "./colaboradores";
import { criarDocBD, listarSeries } from "./docs";

export type Mapa = {
  id: string; obra_id: string; obra: string; obra_nome: string; familia: string; familia_nome: string; tipo: TipoMapa; objetivo_pct: number;
  n_linhas: number; venda: number; seco: number; objetivo: number; n_propostas: number; n_recebidas: number; proposta_id: string | null;
  fornecedor: string | null; compra: number | null; data_adjudicacao: string | null; encomenda_id: string | null; observacoes: string | null; criado_em: string;
  excel_link: string | null; excel_em: string | null; excel_erro: string | null;
};

/** Mapas comparativos com os totais. É também a listagem COMPRAS (uma linha por mapa). */
export function listarMapas(f: { id?: string; obraId?: string; familia?: string; estado?: string; q?: string } = {}) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql<Mapa[]>`
    select m.id, m.obra_id, o.codigo as obra, o.nome as obra_nome, m.familia_codigo as familia, fa.nome as familia_nome, m.tipo,
           m.objetivo_pct::float8 as objetivo_pct, t.n_linhas, t.venda::float8 as venda, t.seco::float8 as seco, t.objetivo::float8 as objetivo,
           (select count(*)::int from propostas_fornecedor p where p.mapa_id = m.id) as n_propostas,
           (select count(*)::int from propostas_fornecedor p where p.mapa_id = m.id and p.data_rececao is not null) as n_recebidas,
           m.proposta_id, fo.nome as fornecedor, m.valor_compra::float8 as compra, m.data_adjudicacao, m.encomenda_id, m.observacoes, m.criado_em,
           m.excel_link, m.excel_em, m.excel_erro
      from mapas m
      join obras o on o.id = m.obra_id
      join familias fa on fa.codigo = m.familia_codigo
      join mapas_totais t on t.mapa_id = m.id
      left join propostas_fornecedor pa on pa.id = m.proposta_id
      left join fornecedores fo on fo.id = pa.fornecedor_id
     where true
       ${f.id ? sql`and m.id = ${f.id}` : sql``}
       ${f.obraId ? sql`and m.obra_id = ${f.obraId}` : sql``}
       ${f.familia ? sql`and m.familia_codigo = ${f.familia}` : sql``}
       ${f.estado === "adjudicado" ? sql`and m.proposta_id is not null` : f.estado === "aberto" ? sql`and m.proposta_id is null` : sql``}
       ${q ? sql`and (o.codigo ilike ${q} or o.nome ilike ${q} or fa.nome ilike ${q} or fo.nome ilike ${q})` : sql``}
     order by o.codigo desc, m.tipo, m.familia_codigo limit 2000`;
}
export const obterMapa = async (id: string) => (eUuid(id) ? (await listarMapas({ id }))[0] ?? null : null);

export type LinhaMapa = { id: string; artigo: string | null; descricao: string; unidade: string | null; quantidade: number; venda_unit: number; seco_unit: number };
export const linhasMapa = (id: string) => sql<LinhaMapa[]>`
  select id, artigo, descricao, unidade, quantidade::float8 as quantidade, venda_unit::float8 as venda_unit, seco_unit::float8 as seco_unit
    from mapa_linhas where mapa_id = ${id} order by ordem`;

export type PropostaMapa = {
  id: string; fornecedor: string; fornecedor_email: string | null; fornecedor_nif: string | null; data_pedido: string; data_rececao: string | null; link: string | null; notas: string | null; valor: number | null;
  total: number | null; n_precos: number; precos: Record<string, number>;
};
export const propostasMapa = (id: string) => sql<PropostaMapa[]>`
  select p.id, f.nome as fornecedor, f.email as fornecedor_email, f.nif as fornecedor_nif, p.data_pedido, p.data_rececao, p.link, p.notas, p.valor::float8 as valor, t.total::float8 as total, t.n_precos,
         coalesce((select jsonb_object_agg(x.linha_id, x.preco_unitario) from proposta_precos x where x.proposta_id = p.id), '{}'::jsonb) as precos
    from propostas_fornecedor p join fornecedores f on f.id = p.fornecedor_id join propostas_totais t on t.proposta_id = p.id
   where p.mapa_id = ${id} order by p.criado_em`;

export const fornecedoresParaMapa = (id: string, familia: string) => sql<{ id: string; nome: string; email: string | null; tipos: TipoFornecedor[]; da_familia: boolean }[]>`
  select f.id, f.nome, f.email, f.tipos, exists (select 1 from fornecedor_familias ff where ff.fornecedor_id = f.id and ff.familia_codigo = ${familia}) as da_familia
    from fornecedores f where f.ativo and not exists (select 1 from propostas_fornecedor p where p.mapa_id = ${id} and p.fornecedor_id = f.id)
   order by 5 desc, f.nome`;

/** Um mapa por família, com as linhas do orçamento. Devolve os ids dos mapas criados. Não mexe nos mapas que já existem na obra. */
export async function criarMapasBD(obraId: string, tipo: TipoMapa, objetivo: number, linhas: LinhaMapaXls[], por: string) {
  const porFamilia = new Map<string, LinhaMapaXls[]>();
  for (const l of linhas) porFamilia.set(l.familia, [...(porFamilia.get(l.familia) ?? []), l]);
  const familias = [...porFamilia.keys()].sort();
  return sql.begin(async (tx) => {
    const ids: string[] = [];
    const ja = await tx<{ f: string }[]>`select familia_codigo as f from mapas where obra_id = ${obraId} and tipo = ${tipo} and familia_codigo = any(${familias})`;
    if (ja.length) throw new ErroApp(`Esta obra já tem mapas de: ${ja.map((x) => x.f).join(", ")}. Apague-os primeiro se quiser importar de novo.`);
    // Famílias que só existem no Excel entram com o código como nome (o nome acerta-se em Famílias).
    await tx`insert into familias (codigo, nome) select f, f from unnest(${familias}::text[]) f on conflict (codigo) do nothing`;
    for (const f of familias) {
      const [m] = await tx<{ id: string }[]>`insert into mapas ${tx({ obra_id: obraId, familia_codigo: f, tipo, objetivo_pct: objetivo, criado_por: por })} returning id`;
      ids.push(m.id);
      const rows = porFamilia.get(f)!.map(({ artigo, descricao, unidade, quantidade, venda_unit, seco_unit }, i) =>
        ({ mapa_id: m.id, ordem: (i + 1) * 10, artigo, descricao, unidade, quantidade, venda_unit, seco_unit }));
      for (let i = 0; i < rows.length; i += 500) await tx`insert into mapa_linhas ${tx(rows.slice(i, i + 500))}`;
    }
    return ids;
  });
}

type Tx = Parameters<Parameters<typeof sql.begin>[1]>[0];
async function exigirMapa(tx: Tx, id: string, aberto = true) {
  const [m] = await tx<{ id: string; obra_id: string; tipo: string; proposta_id: string | null; encomenda_id: string | null }[]>`
    select id, obra_id, tipo, proposta_id, encomenda_id from mapas where id = ${id} for update`;
  if (!m) throw new ErroApp("Mapa não encontrado.");
  if (aberto && m.proposta_id) throw new ErroApp("O mapa já está adjudicado. Anule a adjudicação para o alterar.");
  return m;
}

export async function atualizarMapaBD(id: string, d: { objetivo_pct: number; observacoes: string | null }) {
  await sql`update mapas set ${sql(d)} where id = ${id}`;
}

export async function apagarMapaBD(id: string) {
  return sql.begin(async (tx) => {
    const m = await exigirMapa(tx, id);
    const [p] = await tx`select 1 from propostas_fornecedor where mapa_id = ${id} and data_rececao is not null limit 1`;
    if (p) throw new ErroApp("O mapa já tem propostas recebidas: não se apaga.");
    await tx`delete from mapas where id = ${id}`;
    return m.obra_id;
  });
}

export async function pedirPropostasBD(mapaId: string, fornecedores: string[], data: string, por: string) {
  return sql.begin(async (tx) => {
    await exigirMapa(tx, mapaId);
    return tx<{ id: string }[]>`insert into propostas_fornecedor ${tx(fornecedores.map((fornecedor_id) => ({ fornecedor_id, mapa_id: mapaId, data_pedido: data, criado_por: por })))} returning id`;
  });
}

/** Preços de um fornecedor. Uma linha vazia fica sem resposta. */
export async function guardarPrecosBD(mapaId: string, propostaId: string, d: { data_rececao: string; valor: number | null; link: string | null; notas: string | null }, precos: Map<string, number>) {
  await sql.begin(async (tx) => {
    await exigirMapa(tx, mapaId);
    const r = await tx`update propostas_fornecedor set ${tx(d)} where id = ${propostaId} and mapa_id = ${mapaId}`;
    if (!r.count) throw new ErroApp("Proposta não encontrada.");
    const validas = new Set((await tx<{ id: string }[]>`select id from mapa_linhas where mapa_id = ${mapaId}`).map((l) => l.id));
    await tx`delete from proposta_precos where proposta_id = ${propostaId}`;
    const rows = [...precos].filter(([l]) => validas.has(l)).map(([linha_id, preco_unitario]) => ({ proposta_id: propostaId, linha_id, preco_unitario }));
    for (let i = 0; i < rows.length; i += 500) await tx`insert into proposta_precos ${tx(rows.slice(i, i + 500))}`;
  });
}

export async function guardarLinkPropostaBD(propostaId: string, link: string) {
  await sql`update propostas_fornecedor set link = ${link} where id = ${propostaId}`;
}

export async function retirarPropostaBD(mapaId: string, propostaId: string) {
  await sql.begin(async (tx) => {
    await exigirMapa(tx, mapaId);
    await tx`delete from propostas_fornecedor where id = ${propostaId} and mapa_id = ${mapaId}`;
  });
}

/** Escolhe o fornecedor: o valor passa para a listagem COMPRAS. */
export async function adjudicarMapaBD(mapaId: string, propostaId: string, data: string) {
  await sql.begin(async (tx) => {
    await exigirMapa(tx, mapaId);
    const [p] = await tx<{ total: number | null }[]>`
      select t.total::float8 as total from propostas_fornecedor p join propostas_totais t on t.proposta_id = p.id where p.id = ${propostaId} and p.mapa_id = ${mapaId}`;
    if (!p) throw new ErroApp("Proposta não encontrada.");
    if (!p.total) throw new ErroApp("A proposta ainda não tem preços.");
    await tx`update mapas set proposta_id = ${propostaId}, data_adjudicacao = ${data}, valor_compra = ${p.total} where id = ${mapaId}`;
  });
}

export async function anularAdjudicacaoBD(mapaId: string) {
  await sql.begin(async (tx) => {
    const m = await exigirMapa(tx, mapaId, false);
    if (m.encomenda_id) {
      const [d] = await tx`select 1 from documentos where id = ${m.encomenda_id} and estado <> 'anulado'`;
      if (d) throw new ErroApp("Já há uma encomenda feita a partir deste mapa: anule-a primeiro.");
    }
    await tx`update mapas set proposta_id = null, data_adjudicacao = null, valor_compra = null, encomenda_id = null where id = ${mapaId}`;
  });
}

/** Nota de encomenda (aberta) com as linhas e os preços da proposta adjudicada. */
export async function encomendarMapaBD(eu: Quem, mapaId: string): Promise<string> {
  const m = await obterMapa(mapaId);
  if (!m?.proposta_id) throw new ErroApp("Adjudique primeiro o mapa.");
  if (m.encomenda_id) {
    const [d] = await sql`select 1 from documentos where id = ${m.encomenda_id} and estado <> 'anulado'`;
    if (d) throw new ErroApp("Este mapa já tem encomenda.");
  }
  const [[p], linhas, [tipo], series] = await Promise.all([
    sql<{ fornecedor_id: string }[]>`select fornecedor_id from propostas_fornecedor where id = ${m.proposta_id}`,
    sql<{ artigo: string | null; descricao: string; unidade: string | null; quantidade: number; preco: number }[]>`
      select l.artigo, l.descricao, l.unidade, l.quantidade::float8 as quantidade, x.preco_unitario::float8 as preco
        from mapa_linhas l join proposta_precos x on x.linha_id = l.id and x.proposta_id = ${m.proposta_id} order by l.ordem`,
    sql<{ id: string; series: string[] }[]>`
      select c.id, array(select serie_id::text from conf_documentos_series where conf_documento_id = c.id) as series
        from conf_documentos c where c.natureza = 'encomenda' and c.ativo order by c.ordem limit 1`,
    listarSeries(),
  ]);
  if (!tipo) throw new ErroApp("Não há nenhum tipo de documento de encomenda ativo em Conf. Documentos.");
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
  const serie = seriePara(series.filter((x) => tipo.series.includes(x.id)), hoje);
  if (!serie) throw new ErroApp("Não há nenhuma série ativa para encomendas.");
  // Sem preços por linha, a encomenda leva uma só linha com o valor adjudicado.
  const rows = linhas.length
    ? linhas.map((l) => ({ designacao: `${l.artigo ? `${l.artigo} ` : ""}${l.descricao}`.slice(0, 500), quantidade: l.quantidade, unidade: l.unidade, preco_unitario: l.preco }))
    : [{ designacao: `${m.familia_nome} conforme proposta`, quantidade: 1, unidade: "vg", preco_unitario: m.compra! }];
  const id = await criarDocBD(eu, {
    tipo_documento_id: tipo.id, serie_id: serie.id, data: hoje, obra_id: m.obra_id, cliente_id: null, fornecedor_id: p.fornecedor_id,
    morada_descarga_id: null, responsavel_id: eu.colaborador.id, observacoes: `Mapa comparativo ${m.obra} · ${m.familia}`,
  }, rows.map((r) => ({ ...r, artigo_id: null, referencia: null, desconto_pct: 0, iva_pct: 23 })));
  await sql`update mapas set encomenda_id = ${id} where id = ${mapaId}`;
  return id;
}
