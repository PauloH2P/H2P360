import "server-only";
import { sql } from "@/lib/db";
import { podeTodos, type Quem } from "@/lib/permissoes";
import { nomeVersao, proximoCodigo } from "@/lib/fluxo";
import { ErroApp } from "./erros";
import { numeroSeguinte } from "@/lib/pedido-orcamento";
import { eUuid } from "./colaboradores";
import { pastaDoMenu } from "./pastas";
import { nomesSubpastas, sharepointConfigurado } from "./sharepoint";

const like = (t: string) => `%${t.replace(/[%_\\]/g, "\\$&")}%`;

export type Orcamento = {
  id: string; numero: string; nome: string; cliente_id: string; cliente: string; pedido_por: string | null; data_pedido: string; data_limite: string | null;
  responsavel_id: string | null; responsavel: string | null; estado: string; pasta_sharepoint: string | null; notas: string | null;
  local_obra: string | null; tipo_obra: string | null; contacto_email: string | null; contacto_telefone: string | null;
  obra_id: string | null; obra_codigo: string | null; versao: number | null; valor: number | null; data_envio: string | null; n_propostas: number;
};

/** A lista mostra a versão adjudicada ou, se ainda não houver, a mais recente. */
export function listarOrcamentos(f: { id?: string; estado?: string; q?: string } = {}) {
  const q = f.q ? like(f.q) : null;
  return sql<Orcamento[]>`
    select o.id, o.numero, o.nome, o.cliente_id, e.nome as cliente, o.pedido_por, o.data_pedido, o.data_limite, o.responsavel_id, r.nome as responsavel,
           o.estado, o.pasta_sharepoint, o.notas, o.local_obra, o.tipo_obra, o.contacto_email, o.contacto_telefone, o.obra_id, ob.codigo as obra_codigo, v.versao, v.valor::float8 as valor, v.data_envio,
           (select count(*)::int from propostas_fornecedor p left join mapas m on m.id = p.mapa_id where p.orcamento_id = o.id or m.obra_id = o.obra_id) as n_propostas
      from orcamentos o
      join empresas e on e.id = o.cliente_id
      left join colaboradores r on r.id = o.responsavel_id
      left join obras ob on ob.id = o.obra_id
      left join lateral (select versao, valor, data_envio from orcamento_versoes where orcamento_id = o.id order by adjudicada desc, versao desc limit 1) v on true
     where true
       ${f.id ? sql`and o.id = ${f.id}` : sql``}
       ${f.estado ? sql`and o.estado = ${f.estado}` : sql``}
       ${q ? sql`and (o.numero ilike ${q} or o.nome ilike ${q} or e.nome ilike ${q} or o.pedido_por ilike ${q})` : sql``}
     order by o.data_pedido desc, o.numero desc limit 1000`;
}
export const obterOrcamento = async (id: string) => (eUuid(id) ? (await listarOrcamentos({ id }))[0] ?? null : null);

/** O orçamento que deu origem à obra, se houver. */
export const orcamentoDaObra = async (obraId: string) =>
  (await sql<{ id: string; numero: string; pasta_sharepoint: string | null }[]>`select id, numero, pasta_sharepoint from orcamentos where obra_id = ${obraId} limit 1`)[0] ?? null;

export type Versao = { id: string; versao: number; valor: number | null; seco: number | null; data_envio: string | null; adjudicada: boolean; notas: string | null; autor: string | null };
export const versoesDe = (orcamentoId: string) => sql<Versao[]>`
  select v.id, v.versao, v.valor::float8 as valor, v.seco::float8 as seco, v.data_envio, v.adjudicada, v.notas, c.nome as autor
    from orcamento_versoes v left join colaboradores c on c.id = v.criado_por where v.orcamento_id = ${orcamentoId} order by v.versao desc`;

/** Conta também com as pastas do SharePoint: a equipa ainda abre orçamentos fora da app. */
export async function proximoNumeroOrcamento() {
  const [naApp, pastas] = await Promise.all([
    sql<{ numero: string }[]>`select numero from orcamentos where numero like 'H2P%'`,
    sharepointConfigurado().then(async (sim) => (sim ? nomesSubpastas(await pastaDoMenu("pasta_orcamentos")) : [])).catch(() => []),
  ]);
  return numeroSeguinte(naApp.map((x) => x.numero), pastas);
}
export const proximoCodigoObra = async () =>
  proximoCodigo((await sql<{ codigo: string }[]>`select codigo from obras where codigo like 'IE%'`).map((x) => x.codigo), "IE");

export type DadosOrcamento = {
  numero: string; nome: string; cliente_id: string; pedido_por: string | null; data_pedido: string; data_limite: string | null;
  responsavel_id: string | null; pasta_sharepoint: string | null; notas: string | null;
  local_obra: string | null; tipo_obra: string | null; contacto_email: string | null; contacto_telefone: string | null;
};

/** Cria o orçamento já com a versão R0. Com `novoCliente`, cria também a empresa (ou aproveita a que já tiver esse nome). */
export async function criarOrcamentoBD({ cliente_id, ...d }: Omit<DadosOrcamento, "cliente_id"> & { cliente_id: string | null }, novoCliente: string | null, por: string) {
  return sql.begin(async (tx) => {
    const cliente = novoCliente ? (await tx<{ id: string }[]>`
      insert into empresas (nome, e_cliente, contacto, email, telefone, criado_por)
      values (${novoCliente}, true, ${d.pedido_por}, ${d.contacto_email}, ${d.contacto_telefone}, ${por})
      on conflict (lower(btrim(nome))) do update set e_cliente = true returning id`)[0].id : cliente_id;
    if (!cliente) throw new ErroApp("Escolha quem pediu o orçamento.");
    const [o] = await tx<{ id: string }[]>`insert into orcamentos ${tx({ ...d, cliente_id: cliente, criado_por: por })} returning id`;
    await tx`insert into orcamento_versoes (orcamento_id, versao, criado_por) values (${o.id}, 0, ${por})`;
    return o.id;
  });
}

export async function atualizarOrcamentoBD(id: string, d: DadosOrcamento, estado: string) {
  await sql.begin(async (tx) => {
    const [o] = await tx<{ estado: string }[]>`select estado from orcamentos where id = ${id} for update`;
    if (!o) throw new ErroApp("Orçamento não encontrado.");
    if (o.estado !== estado && (o.estado === "adjudicado" || estado === "adjudicado")) throw new ErroApp("Para adjudicar use «Adjudicar e abrir obra»; um orçamento adjudicado não muda de estado.");
    await tx`update orcamentos set ${tx({ ...d, estado })} where id = ${id}`;
  });
}

async function exigirAberto(tx: typeof sql, id: string) {
  const [o] = await tx<{ estado: string; cliente_id: string; nome: string; pasta_sharepoint: string | null }[]>`
    select estado, cliente_id, nome, pasta_sharepoint from orcamentos where id = ${id} for update`;
  if (!o) throw new ErroApp("Orçamento não encontrado.");
  if (o.estado === "adjudicado") throw new ErroApp("O orçamento já está adjudicado.");
  return o;
}

/** Nova versão, com os valores da anterior: a partir daqui o orçamento está em negociação. */
export async function novaVersaoBD(id: string, por: string) {
  return sql.begin(async (t) => {
    const tx = t as unknown as typeof sql;
    await exigirAberto(tx, id);
    const [v] = await tx<{ versao: number }[]>`
      insert into orcamento_versoes (orcamento_id, versao, valor, seco, criado_por)
      select orcamento_id, versao + 1, valor, seco, ${por} from orcamento_versoes where orcamento_id = ${id} order by versao desc limit 1 returning versao`;
    await tx`update orcamentos set estado = 'negociacao' where id = ${id}`;
    return nomeVersao(v.versao);
  });
}

/** Valores e envio de uma versão. Só a mais recente se altera; as anteriores ficam para consulta. */
export async function guardarVersaoBD(id: string, versaoId: string, d: { valor: number | null; seco: number | null; data_envio: string | null; notas: string | null }) {
  await sql.begin(async (t) => {
    const tx = t as unknown as typeof sql;
    const o = await exigirAberto(tx, id);
    const [v] = await tx<{ id: string }[]>`select id from orcamento_versoes where orcamento_id = ${id} order by versao desc limit 1`;
    if (v?.id !== versaoId) throw new ErroApp("Só a versão mais recente se pode alterar.");
    if (d.data_envio && d.valor === null) throw new ErroApp("Indique o valor antes de registar o envio.");
    await tx`update orcamento_versoes set ${tx(d)} where id = ${versaoId}`;
    if (d.data_envio && o.estado === "elaboracao") await tx`update orcamentos set estado = 'enviado' where id = ${id}`;
  });
}

/** Adjudica uma versão e abre a obra com o cliente, o valor, a margem e a pasta do orçamento. */
export async function adjudicarBD(eu: Quem, id: string, d: { versao_id: string; codigo: string; localidade: string; diretor_obra_id: string; data: string }) {
  if (!podeTodos(eu, "obras", "criar")) throw new ErroApp("Não tem permissão para abrir obras.");
  return sql.begin(async (t) => {
    const tx = t as unknown as typeof sql;
    const o = await exigirAberto(tx, id);
    const [v] = await tx<{ valor: number | null; seco: number | null }[]>`
      select valor::float8 as valor, seco::float8 as seco from orcamento_versoes where id = ${d.versao_id} and orcamento_id = ${id}`;
    if (!v) throw new ErroApp("Escolha a versão adjudicada.");
    if (!v.valor) throw new ErroApp("A versão escolhida não tem valor.");
    const margem = v.seco === null ? null : Math.max(-100, Math.round(((v.valor - v.seco) / v.valor) * 10000) / 100);
    const [ob] = await tx<{ id: string }[]>`insert into obras ${tx({
      codigo: d.codigo, nome: o.nome, estado: "em_preparacao", cliente_id: o.cliente_id, localidade: d.localidade, diretor_obra_id: d.diretor_obra_id,
      data_adjudicacao: d.data, valor_adjudicado: v.valor, margem_prevista_pct: margem, pasta_sharepoint: o.pasta_sharepoint, criado_por: eu.colaborador.id,
    })} returning id`;
    await tx`update orcamento_versoes set adjudicada = true where id = ${d.versao_id}`;
    await tx`update orcamentos set estado = 'adjudicado', obra_id = ${ob.id} where id = ${id}`;
    return ob.id;
  });
}

// ---------- Propostas de fornecedores ----------

export type Proposta = {
  id: string; fornecedor_id: string; fornecedor: string; orcamento_id: string | null; orcamento: string | null; orcamento_nome: string | null;
  mapa_id: string | null; obra: string | null; familia: string | null; data_pedido: string; data_rececao: string | null; total: number | null;
  link: string | null; notas: string | null; adjudicada: boolean;
};

/** Pedidos de proposta. Os dos mapas aparecem com o orçamento que deu origem à obra. */
export function listarPropostas(f: { orcamentoId?: string; q?: string; pendentes?: boolean } = {}) {
  const q = f.q ? like(f.q) : null;
  return sql<Proposta[]>`
    select p.id, p.fornecedor_id, fo.nome as fornecedor, o.id as orcamento_id, o.numero as orcamento, o.nome as orcamento_nome, p.mapa_id,
           ob.codigo as obra, coalesce(p.familia_codigo, m.familia_codigo) as familia, p.data_pedido, p.data_rececao, t.total::float8 as total,
           p.link, p.notas, coalesce(m.proposta_id = p.id, false) as adjudicada
      from propostas_fornecedor p
      join fornecedores fo on fo.id = p.fornecedor_id
      join propostas_totais t on t.proposta_id = p.id
      left join mapas m on m.id = p.mapa_id
      left join obras ob on ob.id = m.obra_id
      left join orcamentos o on o.id = coalesce(p.orcamento_id, (select x.id from orcamentos x where x.obra_id = m.obra_id))
     where true
       ${f.orcamentoId ? sql`and o.id = ${f.orcamentoId}` : sql``}
       ${f.pendentes ? sql`and p.data_rececao is null` : sql``}
       ${q ? sql`and (fo.nome ilike ${q} or o.numero ilike ${q} or o.nome ilike ${q} or ob.codigo ilike ${q})` : sql``}
     order by p.data_pedido desc, fo.nome limit 1000`;
}

export async function criarPropostaBD(d: { fornecedor_id: string; orcamento_id: string; familia_codigo: string | null; data_pedido: string }, por: string) {
  await sql`insert into propostas_fornecedor ${sql({ ...d, criado_por: por })}`;
}

/** Receção de uma proposta pedida para um orçamento (as dos mapas tratam-se no mapa). */
export async function receberPropostaBD(id: string, d: { data_rececao: string | null; valor: number | null; link: string | null; notas: string | null }) {
  const r = await sql`update propostas_fornecedor set ${sql(d)} where id = ${id} and mapa_id is null`;
  if (!r.count) throw new ErroApp("Esta proposta trata-se no mapa comparativo.");
}
