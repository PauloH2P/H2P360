import "server-only";
import { sql } from "@/lib/db";
import { pode, podeTodos, type Acao, type Quem } from "@/lib/permissoes";
import { ErroApp } from "./erros";
import { eUuid } from "./colaboradores";

export type Bobine = {
  id: string; matricula: string; descricao: string | null; fornecedor_id: string; fornecedor: string; obra_id: string | null; obra: string | null; obra_nome: string | null;
  diretor_obra_id: string | null; encarregado_id: string | null; data_entrada: string; data_saida: string | null; doc_tipo: string | null; doc_numero: string | null;
  doc_saida: string | null; notas: string | null; dias: number;
};

/** Com âmbito "próprio", a bobine é sua se estiver numa obra onde é diretor de obra ou encarregado. */
export const podeNaBobine = (q: Quem, b: { diretor_obra_id: string | null; encarregado_id: string | null }, acao: Acao) =>
  pode(q, "bobines", acao, b.diretor_obra_id) || pode(q, "bobines", acao, b.encarregado_id);

export function listarBobines(q: Quem, f: { id?: string; obraId?: string; fornecedorId?: string; estado?: string; q?: string } = {}) {
  const t = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const eu = q.colaborador.id;
  return sql<Bobine[]>`
    select b.id, b.matricula, b.descricao, b.fornecedor_id, f.nome as fornecedor, b.obra_id, o.codigo as obra, o.nome as obra_nome, o.diretor_obra_id, o.encarregado_id,
           b.data_entrada, b.data_saida, b.doc_tipo, b.doc_numero, b.doc_saida, b.notas, (coalesce(b.data_saida, current_date) - b.data_entrada)::int as dias
      from bobines b join fornecedores f on f.id = b.fornecedor_id left join obras o on o.id = b.obra_id
     where true
       ${podeTodos(q, "bobines", "ver") ? sql`` : sql`and (o.diretor_obra_id = ${eu} or o.encarregado_id = ${eu})`}
       ${f.id ? sql`and b.id = ${f.id}` : sql``}
       ${f.obraId ? sql`and b.obra_id = ${f.obraId}` : sql``}
       ${f.fornecedorId ? sql`and b.fornecedor_id = ${f.fornecedorId}` : sql``}
       ${f.estado === "devolvidas" ? sql`and b.data_saida is not null` : f.estado === "todas" ? sql`` : sql`and b.data_saida is null`}
       ${t ? sql`and (b.matricula ilike ${t} or b.descricao ilike ${t} or f.nome ilike ${t} or o.codigo ilike ${t} or b.doc_numero ilike ${t})` : sql``}
     order by b.data_saida is not null, b.data_entrada, b.matricula limit 1000`;
}
export const obterBobine = async (q: Quem, id: string) => (eUuid(id) ? (await listarBobines(q, { id, estado: "todas" }))[0] ?? null : null);

export const movimentosBobine = (id: string) => sql<{ id: string; tipo: string; de: string | null; para: string | null; data: string; notas: string | null; autor: string | null }[]>`
  select m.id, m.tipo, d.codigo as de, p.codigo as para, m.data, m.notas, a.nome as autor
    from movimentos_bobine m left join obras d on d.id = m.de_obra_id left join obras p on p.id = m.para_obra_id left join colaboradores a on a.id = m.criado_por
   where m.bobine_id = ${id} order by m.criado_em desc`;

/** Obras para onde a pessoa pode mandar bobines. */
export function obrasParaBobines(q: Quem) {
  const eu = q.colaborador.id;
  return sql<{ id: string; codigo: string; nome: string }[]>`
    select id, codigo, nome from obras where estado <> 'fechada'
      ${podeTodos(q, "bobines", "editar") ? sql`` : sql`and (diretor_obra_id = ${eu} or encarregado_id = ${eu})`} order by codigo desc`;
}

export type DadosBobine = {
  matricula: string; descricao: string | null; fornecedor_id: string; data_entrada: string; doc_tipo: string | null; doc_numero: string | null; notas: string | null;
};

type Tx = Parameters<Parameters<typeof sql.begin>[1]>[0];
async function exigirObra(tx: Tx, eu: Quem, obraId: string | null, acao: Acao) {
  if (!obraId) {
    if (!podeTodos(eu, "bobines", acao)) throw new ErroApp("Escolha uma das suas obras.");
    return;
  }
  const [o] = await tx<{ diretor_obra_id: string | null; encarregado_id: string | null }[]>`select diretor_obra_id, encarregado_id from obras where id = ${obraId}`;
  if (!o || !podeNaBobine(eu, o, acao)) throw new ErroApp("Só pode usar as obras onde é diretor de obra ou encarregado.");
}
async function exigirBobine(tx: Tx, eu: Quem, id: string) {
  const [b] = await tx<{ obra_id: string | null; data_saida: string | null; data_entrada: string }[]>`select obra_id, data_saida, data_entrada from bobines where id = ${id} for update`;
  if (!b) throw new ErroApp("Bobine não encontrada.");
  await exigirObra(tx, eu, b.obra_id, "editar");
  return b;
}

export async function criarBobineBD(eu: Quem, d: DadosBobine, obraId: string | null) {
  return sql.begin(async (tx) => {
    await exigirObra(tx, eu, obraId, "criar");
    const [b] = await tx<{ id: string }[]>`insert into bobines ${tx({ ...d, obra_id: obraId, criado_por: eu.colaborador.id })} returning id`;
    await tx`insert into movimentos_bobine ${tx({ bobine_id: b.id, tipo: "entrada", para_obra_id: obraId, data: d.data_entrada, criado_por: eu.colaborador.id })}`;
    return b.id;
  });
}

export async function atualizarBobineBD(eu: Quem, id: string, d: DadosBobine) {
  await sql.begin(async (tx) => {
    const b = await exigirBobine(tx, eu, id);
    if (b.data_saida && d.data_entrada > b.data_saida) throw new ErroApp("A data de entrada é posterior à de saída.");
    await tx`update bobines set ${tx(d)} where id = ${id}`;
  });
}

/** Muda a bobine de obra (null = armazém). */
export async function transferirBobineBD(eu: Quem, id: string, para: string | null, data: string, notas: string | null) {
  await sql.begin(async (tx) => {
    const b = await exigirBobine(tx, eu, id);
    if (b.data_saida) throw new ErroApp("A bobine já foi devolvida ao fornecedor.");
    if (b.obra_id === para) throw new ErroApp("A bobine já está nesse destino.");
    if (para) await exigirObra(tx, eu, para, "editar");
    await tx`update bobines set obra_id = ${para} where id = ${id}`;
    await tx`insert into movimentos_bobine ${tx({ bobine_id: id, tipo: "transferencia", de_obra_id: b.obra_id, para_obra_id: para, data, notas, criado_por: eu.colaborador.id })}`;
  });
}

/** Devolução ao fornecedor: regista a data de saída. A obra fica, para se saber onde esteve. */
export async function devolverBobineBD(eu: Quem, id: string, data: string, docSaida: string | null) {
  await sql.begin(async (tx) => {
    const b = await exigirBobine(tx, eu, id);
    if (b.data_saida) throw new ErroApp("A bobine já foi devolvida.");
    if (data < b.data_entrada) throw new ErroApp("A data de saída é anterior à de entrada.");
    await tx`update bobines set data_saida = ${data}, doc_saida = ${docSaida} where id = ${id}`;
    await tx`insert into movimentos_bobine ${tx({ bobine_id: id, tipo: "devolucao", de_obra_id: b.obra_id, data, notas: docSaida, criado_por: eu.colaborador.id })}`;
  });
}
