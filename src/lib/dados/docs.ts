import "server-only";
import type { TransactionSql } from "postgres";
import { ambitoTipoDoc, podeTipoDoc, tiposDocCom, type Acao, type Quem } from "@/lib/permissoes";
import { sql } from "@/lib/db";
import { NATUREZAS, SEGUINTE, linhasAImportar, origensDe, pendente, seriePara, type LinhaXls } from "@/lib/documentos";
import { ErroApp } from "./erros";
import { precosDoFornecedor } from "./precos";
import { trabalhosMais, valorComTM } from "./trabalhos-mais";
import { eUuid } from "./colaboradores";

// Motor de documentos (migração 0018): séries, tipos, documentos, linhas e ligações origem → destino.

type Tx = TransactionSql;
const hoje = () => new Date().toISOString().slice(0, 10);

// ---------- Número ----------

/** O que vem antes da barra: a obra (REQ TS002/0002) ou a série (GT 2026/0001), conforme o tipo. Recebe os nomes das tabelas na consulta. */
export const prefixo = (d: string, c: string, s: string) =>
  sql`case when ${sql(`${c}.numero_com_obra`)} then (select ox.codigo from obras ox where ox.id = ${sql(`${d}.obra_id`)}) else ${sql(`${s}.nome`)} end`;
/** O mesmo que numeroDoc, em SQL. */
export const numeroSql = (d: string, c: string, s: string) =>
  sql`(coalesce(${sql(`${c}.codigo`)}, 'DOC') || ' ' || ${prefixo(d, c, s)} || '/' || lpad(${sql(`${d}.numero`)}::text, 4, '0'))`;

// ---------- Séries ----------

export type Serie = { id: string; nome: string; data_inicio: string | null; data_fim: string | null; ativo: boolean; n_documentos: number };
export const listarSeries = () => sql<Serie[]>`
  select s.id, s.nome, s.data_inicio, s.data_fim, s.ativo, (select count(*)::int from documentos d where d.serie_id = s.id) as n_documentos
    from series s order by s.nome desc`;

export async function guardarSerieBD(id: string | null, d: { nome: string; data_inicio: string | null; data_fim: string | null; ativo: boolean }) {
  if (id) {
    const r = await sql`update series set ${sql(d)} where id = ${id}`;
    if (!r.count) throw new ErroApp("Série não encontrada.");
    return;
  }
  await sql.begin(async (tx) => {
    const [s] = await tx<{ id: string }[]>`insert into series ${tx(d)} returning id`;
    // Uma série nova fica disponível em todos os tipos ativos (pode tirar-se em Conf. Documentos).
    await tx`insert into conf_documentos_series (conf_documento_id, serie_id) select id, ${s.id} from conf_documentos where ativo on conflict do nothing`;
  });
}

// ---------- Tipos de documento ----------

export type TipoDoc = {
  id: string; codigo: string | null; nome: string; tipo_entidade: string; natureza: string; movimenta_stock: boolean;
  permite_template: boolean; obriga_morada_descarga: boolean; numero_com_obra: boolean; ativo: boolean; ordem: number; series: string[]; n_documentos: number;
};
export const listarTipos = (soAtivos = false) => sql<TipoDoc[]>`
  select c.*, coalesce((select array_agg(cs.serie_id::text) from conf_documentos_series cs where cs.conf_documento_id = c.id), '{}') as series,
         (select count(*)::int from documentos d where d.tipo_documento_id = c.id) as n_documentos
    from conf_documentos c ${soAtivos ? sql`where c.ativo` : sql``} order by c.ordem, c.nome`;

export type DadosTipo = Omit<TipoDoc, "id" | "series" | "n_documentos">;
export async function guardarTipoBD(id: string | null, d: DadosTipo, series: string[]) {
  await sql.begin(async (tx) => {
    let tid = id;
    if (tid) {
      const r = await tx`update conf_documentos set ${tx(d)} where id = ${tid}`;
      if (!r.count) throw new ErroApp("Tipo de documento não encontrado.");
      await tx`delete from conf_documentos_series where conf_documento_id = ${tid}`;
    } else {
      [{ id: tid }] = await tx<{ id: string }[]>`insert into conf_documentos ${tx(d)} returning id`;
      // Um tipo novo herda, em cada perfil, as permissões de outro tipo da mesma natureza. Sem nenhum, fica desligado (liga-se em Níveis de Acesso).
      await tx`
        insert into permissoes_documentos (perfil_codigo, conf_documento_id, ativo, ver, criar, editar, anular, exportar)
        select distinct on (p.perfil_codigo) p.perfil_codigo, ${tid}::uuid, p.ativo, p.ver, p.criar, p.editar, p.anular, p.exportar
          from permissoes_documentos p join conf_documentos c on c.id = p.conf_documento_id
         where c.natureza = ${d.natureza} and p.perfil_codigo <> 'ADMIN'
         order by p.perfil_codigo, c.ativo desc, c.ordem`;
    }
    if (series.length) await tx`insert into conf_documentos_series ${tx(series.map((serie_id) => ({ conf_documento_id: tid!, serie_id })))}`;
  });
}

// ---------- Permissões ----------

/** Dono do documento para o âmbito "próprio": quem o criou, ou o responsável. */
const donoDe = (eu: Quem, d: { criado_por: string | null; responsavel_id: string | null }) =>
  d.responsavel_id === eu.colaborador.id ? eu.colaborador.id : d.criado_por;
export const podeDoc = (eu: Quem, d: { tipo_id: string; criado_por: string | null; responsavel_id: string | null }, acao: Acao) =>
  podeTipoDoc(eu, d.tipo_id, acao, donoDe(eu, d));

/** Condição SQL: documentos que a pessoa pode ver (ou ver e exportar), tipo a tipo. */
function visiveis(eu: Quem, acao: "ver" | "exportar" = "ver") {
  const me = eu.colaborador.id;
  const tipos = tiposDocCom(eu, "ver").filter((t) => ambitoTipoDoc(eu, t, acao));
  const todos = tipos.filter((t) => ambitoTipoDoc(eu, t, "ver") === "todos" && ambitoTipoDoc(eu, t, acao) === "todos");
  const proprios = tipos.filter((t) => !todos.includes(t));
  return sql`(d.tipo_documento_id = any(${todos}::uuid[])
           or (d.tipo_documento_id = any(${proprios}::uuid[]) and (d.criado_por = ${me} or d.responsavel_id = ${me})))`;
}

// ---------- Documentos ----------

export type DocLista = {
  id: string; numero: number; data: string; estado: string; serie: string; tipo_id: string; tipo_codigo: string | null; tipo_nome: string;
  natureza: string; obra_id: string; obra_codigo: string; obra_nome: string; entidade: string | null; fornecedor_id: string | null;
  cliente_id: string | null; total_liquido: number; total_iva: number; n_linhas: number; criado_por: string | null; responsavel_id: string | null;
  autor: string | null; responsavel: string | null; pendentes: number; at_codigo: string | null;
};

export type FiltroDocs = {
  /** "exportar": só os documentos que a pessoa pode ver e exportar. */
  acao?: "ver" | "exportar";
  id?: string; natureza?: string; tipoId?: string; obraId?: string; fornecedorId?: string; estado?: string; q?: string; soTiposAtivos?: boolean;
  de?: string; ate?: string; limite?: number;
};

export function listarDocs(eu: Quem, f: FiltroDocs) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql<DocLista[]>`
    select d.id, d.numero, d.data, d.estado, ${prefixo('d', 'c', 's')} as serie, c.id as tipo_id, c.codigo as tipo_codigo, c.nome as tipo_nome, c.natureza,
           o.id as obra_id, o.codigo as obra_codigo, o.nome as obra_nome, coalesce(p.nome, cl.nome) as entidade, d.fornecedor_id, d.cliente_id,
           t.total_liquido::float8 as total_liquido, t.total_iva::float8 as total_iva, t.n_linhas, d.criado_por, d.responsavel_id,
           a.nome as autor, r.nome as responsavel, gt.at_codigo,
           (select count(*)::int from documentos_linhas l join documentos_linhas_estado e on e.linha_id = l.id
             where l.documento_id = d.id and l.quantidade > e.qtd_satisfeita) as pendentes
      from documentos d
      join conf_documentos c on c.id = d.tipo_documento_id
      join series s on s.id = d.serie_id
      join obras o on o.id = d.obra_id
      join documentos_totais t on t.documento_id = d.id
      left join fornecedores p on p.id = d.fornecedor_id
      left join empresas cl on cl.id = d.cliente_id
      left join colaboradores a on a.id = d.criado_por
      left join colaboradores r on r.id = d.responsavel_id
      left join guias_transporte gt on gt.documento_id = d.id
     where ${visiveis(eu, f.acao)}
       ${f.id ? sql`and d.id = ${f.id}` : sql``}
       ${f.natureza ? sql`and c.natureza = ${f.natureza}` : sql``}
       ${f.soTiposAtivos ? sql`and c.ativo` : sql``}
       ${f.tipoId ? sql`and c.id = ${f.tipoId}` : sql``}
       ${f.obraId ? sql`and d.obra_id = ${f.obraId}` : sql``}
       ${f.fornecedorId ? sql`and d.fornecedor_id = ${f.fornecedorId}` : sql``}
       ${f.estado && f.estado !== "todos" ? sql`and d.estado = ${f.estado}` : sql``}
       ${f.de ? sql`and d.data >= ${f.de}` : sql``}
       ${f.ate ? sql`and d.data <= ${f.ate}` : sql``}
       ${q ? sql`and (o.codigo ilike ${q} or o.nome ilike ${q} or p.nome ilike ${q} or cl.nome ilike ${q} or d.observacoes ilike ${q}
                      or ${numeroSql('d', 'c', 's')} ilike ${q} or gt.at_codigo ilike ${q})` : sql``}
     order by d.data desc, d.created_at desc limit ${f.limite ?? 1000}`;
}

export type Doc = DocLista & {
  serie_id: string; tipo_entidade: string; obriga_morada_descarga: boolean; movimenta_stock: boolean; observacoes: string | null;
  morada_descarga_id: string | null; morada: { descricao: string; morada: string | null; codigo_postal: string | null; localidade: string | null; contacto: string | null; telemovel: string | null } | null;
  entidade_nif: string | null; entidade_email: string | null; entidade_morada: string | null; fechado_em: string | null; obra_morada: string | null;
};

export async function obterDoc(eu: Quem, id: string): Promise<Doc | null> {
  if (!eUuid(id)) return null;
  const [base] = await listarDocs(eu, { id });
  if (!base) return null;
  const [x] = await sql<Omit<Doc, keyof DocLista>[]>`
    select d.serie_id, c.tipo_entidade, c.obriga_morada_descarga, c.movimenta_stock, d.observacoes, d.morada_descarga_id, d.fechado_em,
           case when m.id is null then null else json_build_object('descricao', m.descricao, 'morada', m.morada, 'codigo_postal', m.codigo_postal,
             'localidade', m.localidade, 'contacto', m.contacto, 'telemovel', m.telemovel) end as morada,
           coalesce(p.nif, cl.nif) as entidade_nif, coalesce(p.email, cl.email) as entidade_email,
           nullif(concat_ws(' · ', coalesce(p.morada, cl.morada), concat_ws(' ', coalesce(p.codigo_postal, cl.codigo_postal), coalesce(p.localidade, cl.localidade))), '') as entidade_morada,
           nullif(concat_ws(' · ', o.morada, o.localidade), '') as obra_morada
      from documentos d join conf_documentos c on c.id = d.tipo_documento_id join obras o on o.id = d.obra_id
      left join moradas_carga_descarga m on m.id = d.morada_descarga_id
      left join fornecedores p on p.id = d.fornecedor_id left join empresas cl on cl.id = d.cliente_id
     where d.id = ${id}`;
  return { ...base, ...x };
}

export type LinhaDoc = {
  id: string; ordem: number; artigo_id: string | null; referencia: string | null; designacao: string; quantidade: number; unidade: string;
  preco_unitario: number; desconto_pct: number; iva_pct: number; total_liquido: number; qtd_satisfeita: number; qtd_pendente: number;
  origens: { documento_id: string; numero: string; quantidade: number }[]; destinos: { documento_id: string; numero: string; quantidade: number }[];
};

export async function linhasDoc(id: string): Promise<LinhaDoc[]> {
  const r = await sql<Omit<LinhaDoc, "qtd_pendente">[]>`
    select l.id, l.ordem, l.artigo_id, l.referencia, l.designacao, l.quantidade::float8 as quantidade, l.unidade,
           l.preco_unitario::float8 as preco_unitario, l.desconto_pct::float8 as desconto_pct, l.iva_pct::float8 as iva_pct,
           l.total_liquido::float8 as total_liquido, e.qtd_satisfeita::float8 as qtd_satisfeita,
           coalesce((select json_agg(json_build_object('documento_id', od.id, 'quantidade', g.quantidade::float8,
                       'numero', ${numeroSql('od', 'oc', 'os')}))
                       from documentos_linhas_ligacoes g join documentos_linhas ol on ol.id = g.linha_origem_id
                       join documentos od on od.id = ol.documento_id join conf_documentos oc on oc.id = od.tipo_documento_id join series os on os.id = od.serie_id
                      where g.linha_destino_id = l.id), '[]') as origens,
           coalesce((select json_agg(json_build_object('documento_id', dd.id, 'quantidade', g.quantidade::float8,
                       'numero', ${numeroSql('dd', 'dc', 'ds')}))
                       from documentos_linhas_ligacoes g join documentos_linhas dl on dl.id = g.linha_destino_id
                       join documentos dd on dd.id = dl.documento_id join conf_documentos dc on dc.id = dd.tipo_documento_id join series ds on ds.id = dd.serie_id
                      where g.linha_origem_id = l.id and dd.estado <> 'anulado'), '[]') as destinos
      from documentos_linhas l join documentos_linhas_estado e on e.linha_id = l.id
     where l.documento_id = ${id} order by l.ordem, l.id`;
  return r.map((l) => ({ ...l, qtd_pendente: pendente(l.quantidade, l.qtd_satisfeita) }));
}

/** Documentos ligados a este (de onde vieram linhas, ou para onde foram). */
export function associados(eu: Quem, id: string) {
  return sql<{ id: string; numero: number; serie: string; tipo_codigo: string | null; tipo_nome: string; estado: string; data: string; relacao: string; total_liquido: number }[]>`
    with ligados as (
      select ol.documento_id as id, 'origem' as relacao from documentos_linhas dl
        join documentos_linhas_ligacoes g on g.linha_destino_id = dl.id join documentos_linhas ol on ol.id = g.linha_origem_id
       where dl.documento_id = ${id}
      union
      select dl.documento_id, 'destino' from documentos_linhas ol
        join documentos_linhas_ligacoes g on g.linha_origem_id = ol.id join documentos_linhas dl on dl.id = g.linha_destino_id
       where ol.documento_id = ${id})
    select distinct d.id, d.numero, ${prefixo('d', 'c', 's')} as serie, c.codigo as tipo_codigo, c.nome as tipo_nome, d.estado, d.data, x.relacao,
           t.total_liquido::float8 as total_liquido
      from ligados x join documentos d on d.id = x.id join conf_documentos c on c.id = d.tipo_documento_id
      join series s on s.id = d.serie_id join documentos_totais t on t.documento_id = d.id
     where ${visiveis(eu)}
     order by d.data, d.numero`;
}

/** Linhas de documentos fechados da mesma obra com quantidade pendente, para importar. */
export async function linhasPendentes(eu: Quem, docId: string) {
  const [d] = await sql<{ obra_id: string; fornecedor_id: string | null; cliente_id: string | null; natureza: string }[]>`
    select d.obra_id, d.fornecedor_id, d.cliente_id, c.natureza from documentos d join conf_documentos c on c.id = d.tipo_documento_id where d.id = ${docId}`;
  const origens = d ? origensDe(d.natureza) : [];
  if (!d || !origens.length) return [];
  const r = await sql<{ id: string; documento_id: string; numero: string; tipo_nome: string; entidade: string | null; referencia: string | null;
    designacao: string; unidade: string; quantidade: number; qtd_satisfeita: number; preco_unitario: number }[]>`
    select l.id, d.id as documento_id, ${numeroSql('d', 'c', 's')} as numero,
           c.nome as tipo_nome, coalesce(p.nome, cl.nome) as entidade, l.referencia, l.designacao, l.unidade,
           l.quantidade::float8 as quantidade, e.qtd_satisfeita::float8 as qtd_satisfeita, l.preco_unitario::float8 as preco_unitario
      from documentos_linhas l join documentos_linhas_estado e on e.linha_id = l.id
      join documentos d on d.id = l.documento_id join conf_documentos c on c.id = d.tipo_documento_id join series s on s.id = d.serie_id
      left join fornecedores p on p.id = d.fornecedor_id left join empresas cl on cl.id = d.cliente_id
     where d.obra_id = ${d.obra_id} and d.id <> ${docId} and d.estado = 'fechado' and l.quantidade > e.qtd_satisfeita
       and c.natureza in ${sql(origens)}
       and (d.fornecedor_id is null or ${d.fornecedor_id}::uuid is null or d.fornecedor_id = ${d.fornecedor_id})
       and ${visiveis(eu)}
     order by d.data, d.numero, l.ordem`;
  return r.map((l) => ({ ...l, qtd_pendente: pendente(l.quantidade, l.qtd_satisfeita) }));
}

// ---------- Guias de transporte ----------

/** inicio_transporte: "2026-12-28T08:30", hora de Portugal. */
export type DadosGuia = { morada_carga_id: string | null; inicio_transporte: string | null; matricula: string | null };
type Local = { descricao: string; morada: string | null; codigo_postal: string | null; localidade: string | null };
export type Guia = DadosGuia & {
  carga: Local | null; at_codigo: string | null; at_registado_em: string | null; at_autor: string | null;
  /** A H2P, que é quem envia e quem recebe. */
  empresa: { nome: string; nif: string | null; morada: string | null; codigo_postal: string | null; localidade: string | null } | null;
};

/** Dados de transporte de um documento já verificado com obterDoc. */
export async function obterGuia(documentoId: string): Promise<Guia | null> {
  const [g] = await sql<Guia[]>`
    select g.morada_carga_id, to_char(g.inicio_transporte, 'YYYY-MM-DD"T"HH24:MI') as inicio_transporte, g.matricula, g.at_codigo, g.at_registado_em, a.nome as at_autor,
           case when m.id is null then null else json_build_object('descricao', m.descricao, 'morada', m.morada, 'codigo_postal', m.codigo_postal, 'localidade', m.localidade) end as carga,
           (select json_build_object('nome', e.nome, 'nif', e.nif, 'morada', e.morada, 'codigo_postal', e.codigo_postal, 'localidade', e.localidade) from empresas e where e.e_propria) as empresa
      from guias_transporte g left join moradas_carga_descarga m on m.id = g.morada_carga_id left join colaboradores a on a.id = g.at_registado_por
     where g.documento_id = ${documentoId}`;
  return g ?? null;
}

async function gravarGuia(tx: Tx, id: string, g: DadosGuia, data: string) {
  if (g.inicio_transporte && g.inicio_transporte.slice(0, 10) < String(data).slice(0, 10)) throw new ErroApp("O início do transporte não pode ser antes da data da guia.");
  await tx`insert into guias_transporte (documento_id, morada_carga_id, inicio_transporte, matricula)
           values (${id}, ${g.morada_carga_id}, ${g.inicio_transporte}::text::timestamp, ${g.matricula})
           on conflict (documento_id) do update set morada_carga_id = excluded.morada_carga_id, inicio_transporte = excluded.inicio_transporte, matricula = excluded.matricula`;
}

/** Guarda (ou limpa) o código que a AT deu à guia. Só com a guia fechada, para o código corresponder ao que foi comunicado. */
export async function registarCodigoAtBD(eu: Quem, id: string, codigo: string | null) {
  await sql.begin(async (tx) => {
    const d = await exigirDoc(tx, eu, id, "editar", false);
    if (d.natureza !== "transporte") throw new ErroApp("Só as guias de transporte têm código da AT.");
    if (d.estado !== "fechado") throw new ErroApp("Feche a guia antes de registar o código da AT.");
    await tx`update guias_transporte set at_codigo = ${codigo}, at_registado_em = ${codigo ? tx`now()` : null}, at_registado_por = ${codigo ? eu.colaborador.id : null}
              where documento_id = ${id}`;
  });
}

export type DadosCabecalho = {
  tipo_documento_id: string; serie_id: string; data: string | null; obra_id: string; cliente_id: string | null; fornecedor_id: string | null;
  morada_descarga_id: string | null; responsavel_id: string | null; observacoes: string | null;
};

type TipoInfo = { id: string; natureza: string; tipo_entidade: string; obriga_morada_descarga: boolean; numero_com_obra: boolean; ativo: boolean };

async function validarCabecalho(tx: Tx, d: DadosCabecalho): Promise<{ tipo: TipoInfo; dados: DadosCabecalho }> {
  const [tipo] = await tx<TipoInfo[]>`select id, natureza, tipo_entidade, obriga_morada_descarga, numero_com_obra, ativo from conf_documentos where id = ${d.tipo_documento_id}`;
  if (!tipo) throw new ErroApp("Escolha o tipo de documento.");
  const [ok] = await tx`select 1 from conf_documentos_series cs join series s on s.id = cs.serie_id
                         where cs.conf_documento_id = ${tipo.id} and cs.serie_id = ${d.serie_id}`;
  if (!ok) throw new ErroApp("Essa série não está disponível para este tipo de documento.");
  const dados = { ...d };
  if (tipo.tipo_entidade === "fornecedores") {
    if (!dados.fornecedor_id) throw new ErroApp("Escolha o fornecedor.");
    dados.cliente_id = null;
  } else if (tipo.tipo_entidade === "clientes") {
    if (!dados.cliente_id) throw new ErroApp("Escolha o cliente.");
    dados.fornecedor_id = null;
  } else {
    dados.cliente_id = null; dados.fornecedor_id = null;
  }
  return { tipo, dados };
}

export const criarDocBD = (eu: Quem, d: DadosCabecalho, linhas: DadosLinha[] = [], guia?: DadosGuia): Promise<string> =>
  sql.begin((tx) => criarDoc(tx, eu, d, linhas, guia));

async function criarDoc(tx: Tx, eu: Quem, d: DadosCabecalho, linhas: DadosLinha[] = [], guia?: DadosGuia): Promise<string> {
  const { tipo, dados } = await validarCabecalho(tx, d);
  if (!tipo.ativo) throw new ErroApp("Este tipo de documento está inativo.");
  const [s] = await tx<{ ativo: boolean }[]>`select ativo from series where id = ${d.serie_id}`;
  if (!s?.ativo) throw new ErroApp("Esta série está inativa.");
  if (!podeTipoDoc(eu, tipo.id, "criar")) throw new ErroApp("Não tem permissão para criar este tipo de documento.");
  // Número sequencial por tipo e série, ou só por tipo quando leva a obra; o lock evita números repetidos com dois pedidos ao mesmo tempo.
  await tx`select pg_advisory_xact_lock(hashtext(${"doc:" + tipo.id + (tipo.numero_com_obra ? "" : ":" + d.serie_id)}))`;
  const [{ n }] = await tx<{ n: number }[]>`select coalesce(max(numero), 0)::int + 1 as n from documentos where tipo_documento_id = ${tipo.id} ${tipo.numero_com_obra ? tx`` : tx`and serie_id = ${d.serie_id}`}`;
  const [r] = await tx<{ id: string }[]>`
    insert into documentos ${tx({ ...dados, data: dados.data ?? hoje(), numero: n, criado_por: eu.colaborador.id })} returning id`;
  if (tipo.natureza === "transporte") await gravarGuia(tx, r.id, guia ?? { morada_carga_id: null, inicio_transporte: null, matricula: null }, dados.data ?? hoje());
  if (linhas.length) {
    const rows = (await resolverLinhas(tx, linhas, dados.fornecedor_id)).map((l, i) => ({ ...l, documento_id: r.id, ordem: (i + 1) * 10 }));
    for (let i = 0; i < rows.length; i += 200) await tx`insert into documentos_linhas ${tx(rows.slice(i, i + 200))}`;
  }
  return r.id;
}

/**
 * Completa linhas novas com os dados do artigo (designação, referência, unidade e, quando o preço vem vazio, o preço do
 * fornecedor do documento ou o último preço de custo) e normaliza a unidade para uma das unidades de medida (senão "un").
 */
async function resolverLinhas(tx: Tx, linhas: DadosLinha[], fornecedorId: string | null) {
  const precos = await precosDoFornecedor(tx, fornecedorId);
  linhas = linhas.map((l) => (l.artigo_id ? l : { ...l, artigo_id: precos.porRef(l.referencia) }));
  const ids = [...new Set(linhas.map((l) => l.artigo_id).filter((x): x is string => !!x))];
  const refs = [...new Set(linhas.filter((l) => !l.artigo_id && l.referencia).map((l) => l.referencia!))];
  type A = { id: string; referencia: string; designacao: string; unidade: string; preco_custo: number | null };
  const artigos = ids.length || refs.length ? await tx<A[]>`
    select id, referencia, designacao, unidade, preco_custo::float8 as preco_custo from artigos
     where ${ids.length ? tx`id in ${tx(ids)}` : tx`false`} or ${refs.length ? tx`referencia in ${tx(refs)}` : tx`false`}` : [];
  const porId = new Map(artigos.map((a) => [a.id, a]));
  const porRef = new Map(artigos.map((a) => [a.referencia, a]));
  const unidades = new Map((await tx<{ codigo: string }[]>`select codigo from unidades_medida`).map((u) => [u.codigo.toLowerCase(), u.codigo]));
  return linhas.map((l) => {
    const a = l.artigo_id ? porId.get(l.artigo_id) : l.referencia ? porRef.get(l.referencia) : undefined;
    if (l.artigo_id && !a) throw new ErroApp("Artigo não encontrado.");
    const designacao = l.designacao || a?.designacao;
    if (!designacao) throw new ErroApp("Há uma linha sem designação.");
    const p = l.preco_unitario === null && a ? precos.porArtigo.get(a.id) : undefined;
    return {
      artigo_id: a?.id ?? null, referencia: l.referencia || a?.referencia || null, designacao,
      quantidade: l.quantidade, unidade: (l.unidade && unidades.get(l.unidade.toLowerCase())) || a?.unidade || "un",
      preco_unitario: l.preco_unitario ?? p?.preco ?? a?.preco_custo ?? 0, desconto_pct: l.desconto_pct || p?.desconto_pct || 0, iva_pct: l.iva_pct ?? 23,
    };
  });
}

/** Bloqueia o documento e confirma a permissão. */
async function exigirDoc(tx: Tx, eu: Quem, id: string, acao: Acao = "editar", aberto = true) {
  const [d] = await tx<{ id: string; estado: string; natureza: string; criado_por: string | null; responsavel_id: string | null;
    obra_id: string; fornecedor_id: string | null; obriga_morada_descarga: boolean; morada_descarga_id: string | null; data: string; tipo_documento_id: string; serie_id: string }[]>`
    select d.id, d.estado, c.natureza, d.criado_por, d.responsavel_id, d.obra_id, d.fornecedor_id, c.obriga_morada_descarga, d.morada_descarga_id,
           d.data, d.tipo_documento_id, d.serie_id
      from documentos d join conf_documentos c on c.id = d.tipo_documento_id where d.id = ${id} for update of d`;
  if (!d) throw new ErroApp("Documento não encontrado.");
  if (!podeDoc(eu, { ...d, tipo_id: d.tipo_documento_id }, acao)) throw new ErroApp("Não tem permissão para alterar este documento.");
  if (aberto && d.estado !== "aberto") throw new ErroApp(d.estado === "fechado" ? "O documento está fechado." : "O documento está anulado.");
  return d;
}

export async function atualizarDocBD(eu: Quem, id: string, d: DadosCabecalho, guia?: DadosGuia) {
  await sql.begin(async (tx) => {
    const atual = await exigirDoc(tx, eu, id);
    // Tipo e série não mudam depois de criado (o número pertence a eles).
    const { dados } = await validarCabecalho(tx, { ...d, tipo_documento_id: atual.tipo_documento_id, serie_id: atual.serie_id });
    const resto: Partial<DadosCabecalho> = { ...dados, data: dados.data ?? atual.data };
    delete resto.tipo_documento_id; delete resto.serie_id;
    await tx`update documentos set ${tx(resto)} where id = ${id}`;
    if (atual.natureza === "transporte" && guia) await gravarGuia(tx, id, guia, resto.data!);
  });
}

export type DadosLinha = {
  artigo_id: string | null; referencia: string | null; designacao: string | null; quantidade: number; unidade: string | null;
  preco_unitario: number | null; desconto_pct: number | null; iva_pct: number | null;
};

async function proximaOrdem(tx: Tx, docId: string) {
  const [{ o }] = await tx<{ o: number }[]>`select coalesce(max(ordem), 0)::int + 10 as o from documentos_linhas where documento_id = ${docId}`;
  return o;
}

export async function adicionarLinhaBD(eu: Quem, docId: string, d: DadosLinha) {
  await sql.begin(async (tx) => {
    const doc = await exigirDoc(tx, eu, docId);
    let { artigo_id, designacao, preco_unitario, desconto_pct, unidade, referencia } = d;
    const precos = await precosDoFornecedor(tx, doc.fornecedor_id);
    artigo_id ??= precos.porRef(referencia);
    if (artigo_id) {
      const [a] = await tx<{ referencia: string; designacao: string; unidade: string; preco_custo: number | null }[]>`
        select referencia, designacao, unidade, preco_custo::float8 as preco_custo from artigos where id = ${artigo_id}`;
      if (!a) throw new ErroApp("Artigo não encontrado.");
      designacao ||= a.designacao;
      referencia ||= a.referencia;
      const p = preco_unitario === null ? precos.porArtigo.get(artigo_id) : undefined;
      preco_unitario ??= p?.preco ?? a.preco_custo ?? 0;
      desconto_pct ??= p?.desconto_pct ?? 0;
      unidade ||= a.unidade;
    }
    if (!designacao) throw new ErroApp("Escolha um artigo ou escreva a designação.");
    await tx`insert into documentos_linhas ${tx({
      documento_id: docId, ordem: await proximaOrdem(tx, docId), artigo_id, referencia, designacao,
      quantidade: d.quantidade, unidade: unidade || "un", preco_unitario: preco_unitario ?? 0, desconto_pct: desconto_pct ?? 0, iva_pct: d.iva_pct ?? 23,
    })}`;
  });
}

export async function atualizarLinhaBD(eu: Quem, docId: string, linhaId: string, d: { quantidade: number; preco_unitario: number; desconto_pct: number; iva_pct: number }) {
  await sql.begin(async (tx) => {
    await exigirDoc(tx, eu, docId);
    const [{ origem }] = await tx<{ origem: number }[]>`select coalesce(sum(quantidade), 0)::float8 as origem from documentos_linhas_ligacoes where linha_destino_id = ${linhaId}`;
    if (origem > 0 && d.quantidade + 1e-9 < origem) throw new ErroApp("A quantidade não pode ficar abaixo da que veio dos documentos de origem.");
    const r = await tx`update documentos_linhas set ${tx(d)} where id = ${linhaId} and documento_id = ${docId}`;
    if (!r.count) throw new ErroApp("Linha não encontrada.");
  });
}

export async function removerLinhaBD(eu: Quem, docId: string, linhaId: string) {
  await sql.begin(async (tx) => {
    await exigirDoc(tx, eu, docId);
    const [g] = await tx`select 1 from documentos_linhas_ligacoes g join documentos_linhas l on l.id = g.linha_destino_id
                          join documentos d on d.id = l.documento_id where g.linha_origem_id = ${linhaId} and d.estado <> 'anulado' limit 1`;
    if (g) throw new ErroApp("Esta linha já foi levada para outro documento.");
    await tx`delete from documentos_linhas where id = ${linhaId} and documento_id = ${docId}`;
  });
}

/** Importa linhas de outros documentos: escolhas = linha de origem → quantidade a levar. */
export const importarLinhasBD = (eu: Quem, docId: string, escolhas: Map<string, number>, agrupar: boolean) =>
  sql.begin((tx) => importarLinhas(tx, eu, docId, escolhas, agrupar));

async function importarLinhas(tx: Tx, eu: Quem, docId: string, escolhas: Map<string, number>, agrupar: boolean) {
  const d = await exigirDoc(tx, eu, docId);
  const ids = [...escolhas].filter(([, q]) => q > 0).map(([id]) => id);
  if (!ids.length) throw new ErroApp("Escolha pelo menos uma linha com quantidade.");
  // Bloqueia as linhas de origem para que dois documentos não levem o mesmo pendente ao mesmo tempo.
  const origens = await tx<{ id: string; artigo_id: string | null; referencia: string | null; designacao: string; unidade: string;
    preco_unitario: number; desconto_pct: number; iva_pct: number; quantidade: number; obra_id: string; estado: string; fornecedor_id: string | null;
    documento_id: string; natureza: string }[]>`
    select l.id, l.artigo_id, l.referencia, l.designacao, l.unidade, l.preco_unitario::float8 as preco_unitario, l.desconto_pct::float8 as desconto_pct,
           l.iva_pct::float8 as iva_pct, l.quantidade::float8 as quantidade, od.obra_id, od.estado, od.fornecedor_id, od.id as documento_id, oc.natureza
      from documentos_linhas l join documentos od on od.id = l.documento_id join conf_documentos oc on oc.id = od.tipo_documento_id
     where l.id in ${tx(ids)} for update of l`;
  const permitidas = origensDe(d.natureza);
  if (origens.length !== ids.length) throw new ErroApp("Alguma linha de origem já não existe.");
  const sat = new Map((await tx<{ linha_id: string; q: number }[]>`
    select linha_id, qtd_satisfeita::float8 as q from documentos_linhas_estado where linha_id in ${tx(ids)}`).map((x) => [x.linha_id, x.q]));
  const precos = await precosDoFornecedor(tx, d.fornecedor_id);
  const lista = origens.map((o) => {
    if (o.documento_id === docId) throw new ErroApp("Não pode importar linhas do próprio documento.");
    if (o.obra_id !== d.obra_id) throw new ErroApp("Só se importam linhas de documentos da mesma obra.");
    if (o.estado !== "fechado") throw new ErroApp("Só se importam linhas de documentos fechados.");
    if (!permitidas.includes(o.natureza as never)) throw new ErroApp("Este tipo de documento não pode receber linhas desse documento.");
    if (o.fornecedor_id && d.fornecedor_id && o.fornecedor_id !== d.fornecedor_id) throw new ErroApp("A linha é de outro fornecedor.");
    const a_levar = escolhas.get(o.id)!;
    const falta = pendente(o.quantidade, sat.get(o.id) ?? 0);
    if (a_levar > falta + 1e-9) throw new ErroApp(`«${o.designacao}»: só faltam ${falta.toLocaleString("pt-PT")}.`);
    // Uma requisição ainda não tem fornecedor: ao passar a encomenda, fica o preço combinado com ele.
    const p = o.natureza === "requisicao" && o.artigo_id ? precos.porArtigo.get(o.artigo_id) : undefined;
    return { id: o.id, artigo_id: o.artigo_id, referencia: o.referencia, designacao: o.designacao, unidade: o.unidade,
      preco_unitario: p?.preco ?? o.preco_unitario, desconto_pct: p?.desconto_pct ?? o.desconto_pct, iva_pct: o.iva_pct, a_levar };
  });
  let ordem = await proximaOrdem(tx, docId);
  const novas = linhasAImportar(lista, agrupar);
  for (const n of novas) {
    const { origens: ors, ...linha } = n;
    const [l] = await tx<{ id: string }[]>`insert into documentos_linhas ${tx({ ...linha, documento_id: docId, ordem })} returning id`;
    ordem += 10;
    await tx`insert into documentos_linhas_ligacoes ${tx(ors.map((o) => ({ linha_origem_id: o.id, linha_destino_id: l.id, quantidade: o.quantidade })))}`;
  }
  return novas.length;
}

/**
 * Requisição → encomenda, encomenda → fatura de compra: cria o documento seguinte (aberto) com tudo o que falta satisfazer.
 * Para dividir por fornecedores, retiram-se linhas do novo documento: voltam a ficar pendentes na origem.
 */
export async function transformarDocBD(eu: Quem, id: string, fornecedorId: string | null): Promise<string> {
  return sql.begin(async (tx) => {
    const [o] = await tx<{ estado: string; natureza: string; obra_id: string; fornecedor_id: string | null; morada_descarga_id: string | null; responsavel_id: string | null;
      criado_por: string | null; observacoes: string | null; tipo_id: string }[]>`
      select d.tipo_documento_id as tipo_id, d.estado, c.natureza, d.obra_id, d.fornecedor_id, d.morada_descarga_id, d.responsavel_id, d.criado_por, d.observacoes
        from documentos d join conf_documentos c on c.id = d.tipo_documento_id where d.id = ${id} for update of d`;
    if (!o || !podeDoc(eu, o, "ver")) throw new ErroApp("Documento não encontrado.");
    const para = SEGUINTE[o.natureza];
    if (!para) throw new ErroApp("Este documento não se transforma noutro.");
    if (o.estado !== "fechado") throw new ErroApp("Feche o documento antes de o transformar.");
    const linhas = await tx<{ id: string; quantidade: number; feita: number }[]>`
      select l.id, l.quantidade::float8 as quantidade, e.qtd_satisfeita::float8 as feita
        from documentos_linhas l join documentos_linhas_estado e on e.linha_id = l.id where l.documento_id = ${id} order by l.ordem`;
    const escolhas = new Map(linhas.map((l) => [l.id, pendente(l.quantidade, l.feita)] as const).filter(([, q]) => q > 0));
    if (!escolhas.size) throw new ErroApp("Já não há quantidades pendentes neste documento.");
    const tipos = await tx<{ id: string }[]>`select id from conf_documentos where natureza = ${para} and ativo order by ordem, nome`;
    if (!tipos.length) throw new ErroApp(`Não há nenhum tipo de documento «${NATUREZAS[para]}» ativo em Conf. Documentos.`);
    const tipo = tipos.find((t) => podeTipoDoc(eu, t.id, "criar"));
    if (!tipo) throw new ErroApp("Não tem permissão para criar este tipo de documento.");
    const series = await tx<Serie[]>`select s.* from series s join conf_documentos_series cs on cs.serie_id = s.id where cs.conf_documento_id = ${tipo.id} order by s.nome desc`;
    const data = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
    const serie = seriePara([...series], data);
    if (!serie) throw new ErroApp("Não há nenhuma série ativa para esse tipo de documento.");
    const novo = await criarDoc(tx, eu, {
      tipo_documento_id: tipo.id, serie_id: serie.id, data, obra_id: o.obra_id, cliente_id: null, fornecedor_id: o.fornecedor_id ?? fornecedorId,
      morada_descarga_id: o.morada_descarga_id, responsavel_id: o.responsavel_id ?? eu.colaborador.id, observacoes: o.observacoes,
    });
    await importarLinhas(tx, eu, novo, escolhas, false);
    return novo;
  });
}

/** Importa linhas de um Excel. A referência liga ao artigo quando existe; a unidade tem de existir na tabela, senão usa a do artigo ou "un". */
export async function importarXlsBD(eu: Quem, docId: string, linhas: LinhaXls[], iva: number) {
  return sql.begin(async (tx) => {
    const doc = await exigirDoc(tx, eu, docId);
    const precos = await precosDoFornecedor(tx, doc.fornecedor_id);
    const refs = [...new Set(linhas.map((l) => l.referencia).filter((r): r is string => !!r))];
    const artigos = new Map((refs.length ? await tx<{ id: string; referencia: string; unidade: string }[]>`
      select id, referencia, unidade from artigos where referencia in ${tx(refs)}` : []).map((a) => [a.referencia, a]));
    const unidades = new Set((await tx<{ codigo: string }[]>`select codigo from unidades_medida`).map((u) => u.codigo));
    const porMinusc = new Map([...unidades].map((u) => [u.toLowerCase(), u]));
    let ordem = await proximaOrdem(tx, docId);
    const rows = linhas.map((l) => {
      const a = l.referencia ? artigos.get(l.referencia) : undefined;
      const un = (l.unidade && porMinusc.get(l.unidade.toLowerCase())) || a?.unidade || "un";
      const artigo_id = a?.id ?? precos.porRef(l.referencia);
      const p = !l.preco_unitario && artigo_id ? precos.porArtigo.get(artigo_id) : undefined;
      const r = { documento_id: docId, ordem, artigo_id, referencia: l.referencia, designacao: l.designacao,
        quantidade: l.quantidade, unidade: un, preco_unitario: p?.preco ?? l.preco_unitario, desconto_pct: l.desconto_pct || p?.desconto_pct || 0, iva_pct: iva };
      ordem += 10;
      return r;
    });
    for (let i = 0; i < rows.length; i += 200) await tx`insert into documentos_linhas ${tx(rows.slice(i, i + 200))}`;
    return { linhas: rows.length, ligadas: rows.filter((r) => r.artigo_id).length };
  });
}

export async function fecharDocBD(eu: Quem, id: string) {
  await sql.begin(async (tx) => {
    const d = await exigirDoc(tx, eu, id);
    const [t] = await tx<{ n_linhas: number; total_liquido: number }[]>`select n_linhas, total_liquido::float8 as total_liquido from documentos_totais where documento_id = ${id}`;
    if (!t.n_linhas) throw new ErroApp("O documento não tem linhas.");
    if (d.obriga_morada_descarga && !d.morada_descarga_id) throw new ErroApp("Este tipo de documento obriga a morada de descarga.");
    if (d.natureza === "transporte") {
      const [g] = await tx`select 1 from guias_transporte where documento_id = ${id} and morada_carga_id is not null and inicio_transporte is not null`;
      if (!g) throw new ErroApp("Falta a morada de carga ou o início do transporte.");
    }
    if (["encomenda", "fatura"].includes(d.natureza) && t.total_liquido <= 0) throw new ErroApp("O documento está a 0 €: confirme os preços antes de fechar.");
    await tx`update documentos set estado = 'fechado', fechado_em = now() where id = ${id}`;
    // Guia de receção ou fatura de compra: o último preço de custo do artigo passa a ser o preço líquido do documento.
    if (d.natureza === "guia" || d.natureza === "fatura") {
      await tx`
        update artigos a set preco_custo = x.liquido, preco_atualizado_em = ${d.data}
          from (select distinct on (l.artigo_id) l.artigo_id, round(l.preco_unitario * (1 - l.desconto_pct / 100), 4) as liquido
                  from documentos_linhas l where l.documento_id = ${id} and l.artigo_id is not null and l.preco_unitario > 0
                 order by l.artigo_id, l.ordem desc) x
         where a.id = x.artigo_id`;
    }
  });
}

/** Volta a abrir um documento fechado, se nenhuma linha foi ainda levada para outro documento. */
export async function reabrirDocBD(eu: Quem, id: string) {
  await sql.begin(async (tx) => {
    const d = await exigirDoc(tx, eu, id, "editar", false);
    if (d.estado !== "fechado") throw new ErroApp("Só um documento fechado pode ser reaberto.");
    const [at] = await tx`select 1 from guias_transporte where documento_id = ${id} and at_codigo is not null`;
    if (at) throw new ErroApp("A guia já tem código da AT: não pode ser reaberta. Se está errada, anule-a e faça outra.");
    await semDestinos(tx, id, "Já há documentos feitos a partir deste: não pode ser reaberto.");
    await tx`update documentos set estado = 'aberto', fechado_em = null where id = ${id}`;
  });
}

async function semDestinos(tx: Tx, id: string, msg: string) {
  const [g] = await tx`select 1 from documentos_linhas ol join documentos_linhas_ligacoes g on g.linha_origem_id = ol.id
                        join documentos_linhas dl on dl.id = g.linha_destino_id join documentos dd on dd.id = dl.documento_id
                       where ol.documento_id = ${id} and dd.estado <> 'anulado' limit 1`;
  if (g) throw new ErroApp(msg);
}

export async function anularDocBD(eu: Quem, id: string) {
  await sql.begin(async (tx) => {
    const d = await exigirDoc(tx, eu, id, "anular", false);
    if (d.estado === "anulado") return;
    await semDestinos(tx, id, "Já há documentos feitos a partir deste: anule-os primeiro.");
    await tx`update documentos set estado = 'anulado' where id = ${id}`;
  });
}

/** Duplica cabeçalho e linhas num documento novo (aberto, com a data de hoje), sem as ligações. */
export async function duplicarDocBD(eu: Quem, id: string): Promise<string> {
  const [o] = await sql<(DadosCabecalho & { natureza: string; criado_por: string | null; responsavel_id: string | null })[]>`
    select d.tipo_documento_id, d.serie_id, d.obra_id, d.cliente_id, d.fornecedor_id, d.morada_descarga_id, d.responsavel_id, d.observacoes,
           d.criado_por, c.natureza
      from documentos d join conf_documentos c on c.id = d.tipo_documento_id where d.id = ${id}`;
  if (!o || !podeDoc(eu, { ...o, tipo_id: o.tipo_documento_id }, "ver")) throw new ErroApp("Documento não encontrado.");
  const cab: DadosCabecalho = {
    tipo_documento_id: o.tipo_documento_id, serie_id: o.serie_id, obra_id: o.obra_id, cliente_id: o.cliente_id, fornecedor_id: o.fornecedor_id,
    morada_descarga_id: o.morada_descarga_id, responsavel_id: o.responsavel_id, observacoes: o.observacoes, data: null,
  };
  const guia = o.natureza === "transporte" ? await obterGuia(id) : null;
  const novo = await criarDocBD(eu, cab, [], guia ? { morada_carga_id: guia.morada_carga_id, matricula: guia.matricula, inicio_transporte: null } : undefined);
  await sql`insert into documentos_linhas (documento_id, ordem, artigo_id, referencia, designacao, quantidade, unidade, preco_unitario, desconto_pct, iva_pct)
            select ${novo}, ordem, artigo_id, referencia, designacao, quantidade, unidade, preco_unitario, desconto_pct, iva_pct
              from documentos_linhas where documento_id = ${id}`;
  return novo;
}

// ---------- Listas para os formulários ----------

export const listaFornecedoresAtivos = () => sql<{ id: string; nome: string; nif: string | null }[]>`select id, nome, nif from fornecedores where ativo order by nome`;
export const listaClientes = () => sql<{ id: string; nome: string; nif: string | null }[]>`select id, nome, nif from empresas where e_cliente or e_dono_obra order by nome`;
export const listaResponsaveis = () => sql<{ id: string; nome: string }[]>`
  select c.id, c.nome from colaboradores c join empresas e on e.id = c.empresa_id where c.ativo and e.e_propria order by c.nome`;
export const listaMoradasAtivas = () => sql<{ id: string; descricao: string; obra_id: string | null }[]>`
  select id, descricao, obra_id from moradas_carga_descarga where ativo order by descricao`;

// ---------- Custos e margem por obra ----------

export type CustoObra = {
  id: string; codigo: string; nome: string; estado: string; valor_adjudicado: number | null; trabalhos_mais: number; margem_prevista_pct: number | null;
  comprometido: number; recebido: number; faturado_fornecedores: number; mao_obra: number; abertas: number;
};

/** Comprometido = encomendas fechadas; recebido = guias fechadas; faturado = faturas de fornecedor fechadas (sem IVA). */
export function custosPorObra(obraId?: string) {
  return sql<CustoObra[]>`
    select o.id, o.codigo, o.nome, o.estado, ${valorComTM()}::float8 as valor_adjudicado, coalesce(${trabalhosMais()}, 0)::float8 as trabalhos_mais, o.margem_prevista_pct::float8 as margem_prevista_pct,
           coalesce(sum(t.total_liquido) filter (where c.natureza = 'encomenda' and d.estado = 'fechado'), 0)::float8 as comprometido,
           coalesce(sum(t.total_liquido) filter (where c.natureza = 'guia' and d.estado = 'fechado'), 0)::float8 as recebido,
           coalesce(sum(t.total_liquido) filter (where c.natureza = 'fatura' and d.estado = 'fechado'), 0)::float8 as faturado_fornecedores,
           coalesce((select sum(h.custo) from registos_horas h where h.obra_id = o.id), 0)::float8 as mao_obra,
           count(d.id) filter (where c.natureza = 'encomenda' and d.estado = 'aberto')::int as abertas
      from obras o
      left join documentos d on d.obra_id = o.id
      left join conf_documentos c on c.id = d.tipo_documento_id
      left join documentos_totais t on t.documento_id = d.id
     where ${obraId ? sql`o.id = ${obraId}` : sql`o.estado <> 'fechada'`}
     group by o.id, o.codigo, o.nome, o.estado, o.valor_adjudicado, o.margem_prevista_pct
     order by o.codigo`;
}

export const custosObraPorFornecedor = (obraId: string) => sql<{ fornecedor: string; comprometido: number; recebido: number; n: number }[]>`
  select p.nome as fornecedor,
         coalesce(sum(t.total_liquido) filter (where c.natureza = 'encomenda'), 0)::float8 as comprometido,
         coalesce(sum(t.total_liquido) filter (where c.natureza = 'guia'), 0)::float8 as recebido,
         count(*) filter (where c.natureza = 'encomenda')::int as n
    from documentos d join conf_documentos c on c.id = d.tipo_documento_id join documentos_totais t on t.documento_id = d.id
    join fornecedores p on p.id = d.fornecedor_id
   where d.obra_id = ${obraId} and d.estado = 'fechado' and c.natureza in ('encomenda', 'guia')
   group by p.nome order by 2 desc`;
