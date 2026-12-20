import "server-only";
import type { TransactionSql } from "postgres";
import { pode, type Quem } from "@/lib/permissoes";
import { sql } from "@/lib/db";
import { estadoCalculado } from "@/lib/compras";
import { ErroApp } from "./erros";
import { eUuid } from "./colaboradores";

// ---------- Famílias ----------

export type Familia = { codigo: string; nome: string; ativa: boolean; n_artigos: number; n_fornecedores: number };
export const listarFamilias = (estado: FiltroEstado = "todos") => sql<Familia[]>`
  select f.codigo, f.nome, f.ativa,
         (select count(*)::int from artigos a where a.familia_codigo = f.codigo) as n_artigos,
         (select count(*)::int from fornecedor_familias ff where ff.familia_codigo = f.codigo) as n_fornecedores
    from familias f
   where ${estado === "ativos" ? sql`f.ativa` : estado === "inativos" ? sql`not f.ativa` : sql`true`}
   order by f.codigo`;

export async function guardarFamiliaBD(d: { codigo: string; nome: string; ativa: boolean }) {
  await sql`insert into familias (codigo, nome, ativa) values (${d.codigo}, ${d.nome}, ${d.ativa})
            on conflict (codigo) do update set nome = excluded.nome, ativa = excluded.ativa`;
}

// ---------- Fornecedores ----------

export type FornecedorLista = {
  id: string; codigo_erp: string | null; nome: string; nif: string | null; email: string | null; telemovel: string | null;
  localidade: string | null; ativo: boolean; familias: string[]; n_encomendas: number;
};

export async function listarFornecedores(f: { q?: string; familia?: string; semEmail?: boolean; inativos?: boolean }) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql<FornecedorLista[]>`
    select p.id, p.codigo_erp, p.nome, p.nif, p.email, p.telemovel, p.localidade, p.ativo,
           coalesce((select array_agg(ff.familia_codigo order by ff.familia_codigo) from fornecedor_familias ff where ff.fornecedor_id = p.id), '{}') as familias,
           (select count(*)::int from encomendas e where e.fornecedor_id = p.id) as n_encomendas
      from fornecedores p
     where true
       ${f.inativos ? sql`` : sql`and p.ativo`}
       ${q ? sql`and (p.nome ilike ${q} or p.nif ilike ${q} or p.codigo_erp ilike ${q} or p.email ilike ${q})` : sql``}
       ${f.familia ? sql`and exists (select 1 from fornecedor_familias ff where ff.fornecedor_id = p.id and ff.familia_codigo = ${f.familia})` : sql``}
       ${f.semEmail ? sql`and p.email is null` : sql``}
     order by lower(p.nome) limit 1000`;
}

export const listaFornecedores = () =>
  sql<{ id: string; nome: string }[]>`select id, nome from fornecedores where ativo order by lower(nome)`;

export type Fornecedor = FornecedorLista & {
  telefone: string | null; contacto: string | null; morada: string | null; codigo_postal: string | null;
  condicoes_pagamento: string | null; notas: string | null;
};

export async function obterFornecedor(id: string): Promise<Fornecedor | null> {
  if (!eUuid(id)) return null;
  const [f] = await sql<Fornecedor[]>`
    select p.*, coalesce((select array_agg(ff.familia_codigo order by ff.familia_codigo) from fornecedor_familias ff where ff.fornecedor_id = p.id), '{}') as familias,
           (select count(*)::int from encomendas e where e.fornecedor_id = p.id) as n_encomendas
      from fornecedores p where p.id = ${id}`;
  return f ?? null;
}

export type DadosFornecedor = Omit<Fornecedor, "id" | "familias" | "n_encomendas"> & { familias: string[] };

export async function guardarFornecedorBD(id: string | null, d: DadosFornecedor): Promise<string> {
  return sql.begin(async (tx) => {
    const { familias, ...c } = d;
    let fid = id;
    if (fid) {
      const r = await tx`update fornecedores set ${tx(c)} where id = ${fid}`;
      if (!r.count) throw new ErroApp("Fornecedor não encontrado.");
      await tx`delete from fornecedor_familias where fornecedor_id = ${fid}`;
    } else {
      [{ id: fid }] = await tx<{ id: string }[]>`insert into fornecedores ${tx(c)} returning id`;
    }
    if (familias.length) {
      await tx`insert into fornecedor_familias ${tx(familias.map((familia_codigo) => ({ fornecedor_id: fid!, familia_codigo })))}`;
    }
    return fid!;
  });
}

// ---------- Artigos ----------

export type Artigo = {
  id: string; referencia: string; designacao: string; familia_codigo: string | null; unidade: string; marca: string | null;
  preco_custo: number | null; preco1: number | null; preco2: number | null; preco3: number | null;
  preco_atualizado_em: string | null; visivel_app: boolean; ativo: boolean;
};
const colsArtigo = () => sql`id, referencia, designacao, familia_codigo, unidade, marca, preco_custo::float8 as preco_custo,
  preco1::float8 as preco1, preco2::float8 as preco2, preco3::float8 as preco3, preco_atualizado_em, visivel_app, ativo`;

/** Filtro comum às listas: ativos (por omissão), inativos ou todos. */
export type FiltroEstado = "ativos" | "inativos" | "todos";
export const lerEstado = (v: unknown): FiltroEstado => (v === "inativos" || v === "todos" ? v : "ativos");

export async function listarArtigos(f: { q?: string; familia?: string; semPreco?: boolean; estado?: FiltroEstado }) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const estado = f.estado ?? "ativos";
  return sql<Artigo[]>`
    select ${colsArtigo()}
      from artigos
     where true
       ${estado === "ativos" ? sql`and ativo` : estado === "inativos" ? sql`and not ativo` : sql``}
       ${q ? sql`and (referencia ilike ${q} or designacao ilike ${q} or marca ilike ${q})` : sql``}
       ${f.familia ? sql`and familia_codigo = ${f.familia}` : sql``}
       ${f.semPreco ? sql`and coalesce(preco_custo, 0) = 0` : sql``}
     order by referencia limit 2000`;
}

export async function obterArtigo(id: string): Promise<Artigo | null> {
  if (!eUuid(id)) return null;
  const [a] = await sql<Artigo[]>`select ${colsArtigo()} from artigos where id = ${id}`;
  return a ?? null;
}

export type DadosArtigo = Omit<Artigo, "id" | "preco_atualizado_em">;

export async function guardarArtigoBD(id: string | null, d: DadosArtigo): Promise<string> {
  if (id) {
    const [antes] = await sql<{ preco_custo: number | null }[]>`select preco_custo::float8 as preco_custo from artigos where id = ${id}`;
    if (!antes) throw new ErroApp("Artigo não encontrado.");
    const mudouPreco = antes.preco_custo !== d.preco_custo;
    await sql`update artigos set ${sql(d)} ${mudouPreco ? sql`, preco_atualizado_em = current_date` : sql``} where id = ${id}`;
    return id;
  }
  const [r] = await sql<{ id: string }[]>`
    insert into artigos ${sql({ ...d, preco_atualizado_em: d.preco_custo != null ? new Date().toISOString().slice(0, 10) : null })} returning id`;
  return r.id;
}

// ---------- Obras (tabela da migração 0012) ----------

export const listaObras = () =>
  sql<{ id: string; codigo: string; nome: string }[]>`select id, codigo, nome from obras where estado <> 'fechada' order by codigo`;

// ---------- Encomendas ----------

export type EncomendaLista = {
  id: string; ano: number; numero: number; data: string; data_entrega_prevista: string | null; estado: string;
  obra: { id: string; codigo: string; nome: string } | null; fornecedor: { id: string; nome: string };
  total: number; recebido: number; faturado: number; n_linhas: number; criado_por: string | null; autor: string | null;
};

type FiltroEnc = { id?: string; obraId?: string; fornecedorId?: string; estado?: string; de?: string; ate?: string; criadoPor?: string; aZero?: boolean };

export async function listarEncomendas(f: FiltroEnc) {
  const r = await sql<(Omit<EncomendaLista, "obra" | "fornecedor"> & { o_id: string | null; o_codigo: string | null; o_nome: string | null; f_id: string; f_nome: string })[]>`
    select e.id, e.ano, e.numero, e.data, e.data_entrega_prevista, e.estado, e.criado_por, a.nome as autor,
           o.id as o_id, o.codigo as o_codigo, o.nome as o_nome, p.id as f_id, p.nome as f_nome,
           t.total::float8 as total, t.recebido::float8 as recebido, t.faturado::float8 as faturado, t.n_linhas
      from encomendas e
      join encomendas_totais t on t.encomenda_id = e.id
      join fornecedores p on p.id = e.fornecedor_id
      left join obras o on o.id = e.obra_id
      left join colaboradores a on a.id = e.criado_por
     where true
       ${f.id ? sql`and e.id = ${f.id}` : sql``}
       ${f.obraId ? sql`and e.obra_id = ${f.obraId}` : sql``}
       ${f.fornecedorId ? sql`and e.fornecedor_id = ${f.fornecedorId}` : sql``}
       ${f.estado === "abertas" ? sql`and e.estado in ('rascunho', 'enviada', 'parcial', 'entregue')` : f.estado ? sql`and e.estado = ${f.estado}` : sql``}
       ${f.de ? sql`and e.data >= ${f.de}` : sql``}
       ${f.ate ? sql`and e.data <= ${f.ate}` : sql``}
       ${f.criadoPor ? sql`and e.criado_por = ${f.criadoPor}` : sql``}
       ${f.aZero ? sql`and e.estado <> 'anulada' and t.total = 0` : sql``}
     order by e.ano desc, e.numero desc limit 1000`;
  return r.map(({ o_id, o_codigo, o_nome, f_id, f_nome, ...e }) => ({
    ...e, obra: o_id ? { id: o_id, codigo: o_codigo!, nome: o_nome! } : null, fornecedor: { id: f_id, nome: f_nome },
  })) as EncomendaLista[];
}

export type Linha = {
  id: string; ordem: number; artigo_id: string | null; referencia: string | null; descricao: string; unidade: string;
  quantidade: number; preco_unitario: number; desconto_pct: number; total: number; recebida: number;
};

export type Encomenda = EncomendaLista & {
  local_entrega: string | null; contacto_obra: string | null; condicoes: string | null; notas: string | null; enviada_em: string | null;
  fornecedor_email: string | null;
};

export async function obterEncomenda(id: string): Promise<Encomenda | null> {
  if (!eUuid(id)) return null;
  const [e] = await sql<{ id: string; local_entrega: string | null; contacto_obra: string | null; condicoes: string | null; notas: string | null; enviada_em: string | null; fornecedor_email: string | null }[]>`
    select e.id, e.local_entrega, e.contacto_obra, e.condicoes, e.notas, e.enviada_em, p.email as fornecedor_email
      from encomendas e join fornecedores p on p.id = e.fornecedor_id where e.id = ${id}`;
  if (!e) return null;
  const [lista] = await listarEncomendas({ id });
  return lista ? { ...lista, ...e } : null;
}

export const linhasEncomenda = (id: string) => sql<Linha[]>`
  select l.id, l.ordem, l.artigo_id, a.referencia, l.descricao, l.unidade, l.quantidade::float8 as quantidade,
         l.preco_unitario::float8 as preco_unitario, l.desconto_pct::float8 as desconto_pct, l.total::float8 as total,
         coalesce((select sum(gl.quantidade) from guia_linhas gl where gl.linha_id = l.id), 0)::float8 as recebida
    from encomenda_linhas l left join artigos a on a.id = l.artigo_id
   where l.encomenda_id = ${id} order by l.ordem, l.id`;

export async function guiasEncomenda(id: string) {
  return sql<{ id: string; numero_guia: string; data: string; notas: string | null; autor: string | null; valor: number }[]>`
    select g.id, g.numero_guia, g.data, g.notas, c.nome as autor,
           coalesce((select sum(round(gl.quantidade * l.preco_unitario * (1 - l.desconto_pct / 100), 2))
                       from guia_linhas gl join encomenda_linhas l on l.id = gl.linha_id where gl.guia_id = g.id), 0)::float8 as valor
      from guias_entrada g left join colaboradores c on c.id = g.criado_por
     where g.encomenda_id = ${id} order by g.data desc, g.created_at desc`;
}

export const faturasEncomenda = (id: string) => sql<{ id: string; numero: string; data: string; valor: number; notas: string | null }[]>`
  select id, numero, data, valor::float8 as valor, notas from faturas_fornecedor where encomenda_id = ${id} order by data desc`;

export const podeVerEncomenda = (eu: Quem, e: { criado_por: string | null }) => pode(eu, "encomendas", "ver", e.criado_por);

type Tx = TransactionSql;

/** Bloqueia a encomenda e confirma a permissão (editar no âmbito todos, ou próprio se foi o próprio a criar). */
async function exigirEncomenda(tx: Tx, eu: Quem, id: string, acao: "editar" | "anular" = "editar") {
  const [e] = await tx<{ estado: string; criado_por: string | null }[]>`select estado, criado_por from encomendas where id = ${id} for update`;
  if (!e) throw new ErroApp("Encomenda não encontrada.");
  if (!pode(eu, "encomendas", acao, e.criado_por)) throw new ErroApp("Não tem permissão para alterar esta encomenda.");
  return e;
}

/** Recalcula o estado a partir das guias e faturas (fecho automático). */
async function recalcularEstado(tx: Tx, id: string) {
  const [e] = await tx<{ estado: string }[]>`select estado from encomendas where id = ${id}`;
  const linhas = await tx<{ quantidade: number; recebida: number }[]>`
    select l.quantidade::float8 as quantidade, coalesce((select sum(gl.quantidade) from guia_linhas gl where gl.linha_id = l.id), 0)::float8 as recebida
      from encomenda_linhas l where l.encomenda_id = ${id}`;
  const [t] = await tx<{ total: number; faturado: number }[]>`select total::float8 as total, faturado::float8 as faturado from encomendas_totais where encomenda_id = ${id}`;
  const novo = estadoCalculado(e.estado, linhas, t.total, t.faturado);
  if (novo !== e.estado) await tx`update encomendas set estado = ${novo} where id = ${id}`;
}

export type DadosCabecalho = {
  obra_id: string | null; fornecedor_id: string; data: string | null; data_entrega_prevista: string | null;
  local_entrega: string | null; contacto_obra: string | null; condicoes: string | null; notas: string | null;
};

export async function criarEncomendaBD(eu: Quem, d: DadosCabecalho): Promise<string> {
  return sql.begin(async (tx) => {
    const data = d.data ?? new Date().toISOString().slice(0, 10);
    const ano = Number(data.slice(0, 4));
    // Número sequencial por ano; o lock evita números repetidos com dois pedidos ao mesmo tempo.
    await tx`select pg_advisory_xact_lock(hashtext('encomendas_numero'), ${ano})`;
    const [{ n }] = await tx<{ n: number }[]>`select coalesce(max(numero), 0)::int + 1 as n from encomendas where ano = ${ano}`;
    const [r] = await tx<{ id: string }[]>`
      insert into encomendas ${tx({ ...d, data, ano, numero: n, criado_por: eu.colaborador.id })} returning id`;
    return r.id;
  });
}

export async function atualizarEncomendaBD(eu: Quem, id: string, d: DadosCabecalho) {
  await sql.begin(async (tx) => {
    const e = await exigirEncomenda(tx, eu, id);
    if (e.estado === "anulada" || e.estado === "faturada") throw new ErroApp("Esta encomenda já não pode ser alterada.");
    await tx`update encomendas set ${tx({ ...d, data: d.data ?? undefined })} where id = ${id}`;
  });
}

export type DadosLinha = {
  artigo_id: string | null; descricao: string | null; unidade: string; quantidade: number; preco_unitario: number | null; desconto_pct: number | null;
};

export async function adicionarLinhaBD(eu: Quem, id: string, d: DadosLinha) {
  await sql.begin(async (tx) => {
    const e = await exigirEncomenda(tx, eu, id);
    if (!["rascunho", "enviada"].includes(e.estado)) throw new ErroApp("Só se acrescentam linhas a encomendas em rascunho ou enviadas.");
    let { descricao, preco_unitario, unidade } = d;
    if (d.artigo_id) {
      const [a] = await tx<{ designacao: string; unidade: string; preco_custo: number | null }[]>`
        select designacao, unidade, preco_custo::float8 as preco_custo from artigos where id = ${d.artigo_id}`;
      if (!a) throw new ErroApp("Artigo não encontrado.");
      descricao ??= a.designacao;
      preco_unitario ??= a.preco_custo ?? 0;
      unidade = d.unidade || a.unidade;
    }
    if (!descricao) throw new ErroApp("Escolha um artigo ou escreva a descrição.");
    const [{ o }] = await tx<{ o: number }[]>`select coalesce(max(ordem), 0)::int + 10 as o from encomenda_linhas where encomenda_id = ${id}`;
    await tx`insert into encomenda_linhas ${tx({
      encomenda_id: id, ordem: o, artigo_id: d.artigo_id, descricao, unidade, quantidade: d.quantidade,
      preco_unitario: preco_unitario ?? 0, desconto_pct: d.desconto_pct ?? 0,
    })}`;
  });
}

export async function removerLinhaBD(eu: Quem, id: string, linhaId: string) {
  await sql.begin(async (tx) => {
    const e = await exigirEncomenda(tx, eu, id);
    if (!["rascunho", "enviada"].includes(e.estado)) throw new ErroApp("Esta encomenda já tem entregas: não se removem linhas.");
    const [g] = await tx`select 1 from guia_linhas where linha_id = ${linhaId} limit 1`;
    if (g) throw new ErroApp("Esta linha já tem entregas registadas.");
    await tx`delete from encomenda_linhas where id = ${linhaId} and encomenda_id = ${id}`;
  });
}

export async function mudarEstadoBD(eu: Quem, id: string, para: "enviada" | "anulada" | "rascunho") {
  await sql.begin(async (tx) => {
    const e = await exigirEncomenda(tx, eu, id, para === "anulada" ? "anular" : "editar");
    if (para === "enviada") {
      if (e.estado !== "rascunho") throw new ErroApp("Só um rascunho pode ser marcado como enviado.");
      const [t] = await tx<{ total: number; n_linhas: number }[]>`select total::float8 as total, n_linhas from encomendas_totais where encomenda_id = ${id}`;
      if (!t.n_linhas) throw new ErroApp("A encomenda não tem linhas.");
      if (t.total <= 0) throw new ErroApp("A encomenda está a 0 €: confirme os preços antes de enviar.");
      await tx`update encomendas set estado = 'enviada', enviada_em = now() where id = ${id}`;
    } else if (para === "rascunho") {
      if (e.estado !== "enviada") throw new ErroApp("Só uma encomenda enviada sem entregas volta a rascunho.");
      await tx`update encomendas set estado = 'rascunho', enviada_em = null where id = ${id}`;
    } else {
      if (e.estado === "anulada") return;
      const [g] = await tx`select 1 from guias_entrada where encomenda_id = ${id} limit 1`;
      if (g) throw new ErroApp("Esta encomenda já tem guias de entrada: não pode ser anulada.");
      await tx`update encomendas set estado = 'anulada' where id = ${id}`;
    }
  });
}

/** Regista uma guia de entrada. quantidades: linha_id → quantidade recebida nesta guia. Atualiza o preço de custo dos artigos. */
export async function registarGuiaBD(eu: Quem, id: string, g: { numero_guia: string; data: string | null; notas: string | null }, quantidades: Map<string, number>) {
  await sql.begin(async (tx) => {
    const e = await exigirEncomenda(tx, eu, id);
    if (!["enviada", "parcial"].includes(e.estado)) throw new ErroApp("Só se registam guias em encomendas enviadas ou com entrega parcial.");
    const linhas = await tx<{ id: string; artigo_id: string | null; quantidade: number; preco_unitario: number; desconto_pct: number; recebida: number }[]>`
      select l.id, l.artigo_id, l.quantidade::float8 as quantidade, l.preco_unitario::float8 as preco_unitario, l.desconto_pct::float8 as desconto_pct,
             coalesce((select sum(gl.quantidade) from guia_linhas gl where gl.linha_id = l.id), 0)::float8 as recebida
        from encomenda_linhas l where l.encomenda_id = ${id}`;
    const porId = new Map(linhas.map((l) => [l.id, l]));
    const entradas = [...quantidades].filter(([, q]) => q > 0);
    if (!entradas.length) throw new ErroApp("Indique a quantidade recebida em pelo menos uma linha.");
    for (const [lid] of entradas) if (!porId.has(lid)) throw new ErroApp("Linha inválida.");
    const [guia] = await tx<{ id: string }[]>`
      insert into guias_entrada ${tx({ encomenda_id: id, numero_guia: g.numero_guia, data: g.data ?? new Date().toISOString().slice(0, 10), notas: g.notas, criado_por: eu.colaborador.id })}
      returning id`;
    await tx`insert into guia_linhas ${tx(entradas.map(([linha_id, quantidade]) => ({ guia_id: guia.id, linha_id, quantidade })))}`;
    // Último preço de custo do artigo = preço líquido desta encomenda.
    for (const [lid] of entradas) {
      const l = porId.get(lid)!;
      if (!l.artigo_id || l.preco_unitario <= 0) continue;
      const liquido = Math.round(l.preco_unitario * (1 - l.desconto_pct / 100) * 10000) / 10000;
      await tx`update artigos set preco_custo = ${liquido}, preco_atualizado_em = ${g.data ?? new Date().toISOString().slice(0, 10)} where id = ${l.artigo_id}`;
    }
    await recalcularEstado(tx, id);
  });
}

export async function apagarGuiaBD(eu: Quem, id: string, guiaId: string) {
  await sql.begin(async (tx) => {
    const e = await exigirEncomenda(tx, eu, id);
    if (e.estado === "faturada") throw new ErroApp("A encomenda já está faturada.");
    await tx`delete from guias_entrada where id = ${guiaId} and encomenda_id = ${id}`;
    await recalcularEstado(tx, id);
  });
}

export async function registarFaturaBD(eu: Quem, id: string, f: { numero: string; data: string; valor: number; notas: string | null }) {
  await sql.begin(async (tx) => {
    const e = await exigirEncomenda(tx, eu, id);
    if (!["enviada", "parcial", "entregue"].includes(e.estado)) throw new ErroApp("Só se registam faturas em encomendas enviadas ou entregues.");
    await tx`insert into faturas_fornecedor ${tx({ ...f, encomenda_id: id, criado_por: eu.colaborador.id })}`;
    await recalcularEstado(tx, id);
  });
}

// ---------- Custos e margem por obra ----------

export type CustoObra = {
  id: string; codigo: string; nome: string; estado: string; valor_adjudicado: number | null; margem_prevista_pct: number | null;
  comprometido: number; recebido: number; faturado_fornecedores: number; mao_obra: number; abertas: number;
};

export async function custosPorObra(obraId?: string) {
  return sql<CustoObra[]>`
    select o.id, o.codigo, o.nome, o.estado, o.valor_adjudicado::float8 as valor_adjudicado, o.margem_prevista_pct::float8 as margem_prevista_pct,
           coalesce(sum(t.total) filter (where e.estado in ('enviada', 'parcial', 'entregue', 'faturada')), 0)::float8 as comprometido,
           coalesce(sum(t.recebido) filter (where e.estado <> 'anulada'), 0)::float8 as recebido,
           coalesce(sum(t.faturado) filter (where e.estado <> 'anulada'), 0)::float8 as faturado_fornecedores,
           coalesce((select sum(h.custo) from registos_horas h where h.obra_id = o.id), 0)::float8 as mao_obra,
           count(e.id) filter (where e.estado in ('rascunho', 'enviada', 'parcial', 'entregue'))::int as abertas
      from obras o
      left join encomendas e on e.obra_id = o.id
      left join encomendas_totais t on t.encomenda_id = e.id
     where ${obraId ? sql`o.id = ${obraId}` : sql`o.estado <> 'fechada'`}
     group by o.id
     order by o.codigo`;
}

/** Comprometido por fornecedor numa obra. */
export const custosObraPorFornecedor = (obraId: string) => sql<{ fornecedor: string; comprometido: number; recebido: number; n: number }[]>`
  select p.nome as fornecedor, sum(t.total)::float8 as comprometido, sum(t.recebido)::float8 as recebido, count(*)::int as n
    from encomendas e join encomendas_totais t on t.encomenda_id = e.id join fornecedores p on p.id = e.fornecedor_id
   where e.obra_id = ${obraId} and e.estado in ('enviada', 'parcial', 'entregue', 'faturada')
   group by p.nome order by 2 desc`;
