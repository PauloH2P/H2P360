import "server-only";
import { pode, type Quem } from "@/lib/permissoes";
import { sql } from "@/lib/db";
import { ErroApp } from "./erros";
import { eUuid } from "./colaboradores";

export type FerramentaLista = {
  id: string; n_inventario: string | null; nome: string; categoria: string | null; marca: string | null;
  n_serie: string | null; estado: string; atribuida_em: string | null;
  colaborador: { id: string; nome: string } | null;
};

/** Escapa % e _ para pesquisas com ILIKE (o valor continua a ir como parâmetro). */
const padrao = (t: string) => `%${t.replace(/[\\%_]/g, (m) => "\\" + m)}%`;

export async function listarFerramentas(f: { colaboradorId?: string | null; armazem?: boolean; q?: string; categoria?: string }) {
  const q = f.q?.slice(0, 100);
  const linhas = await sql<(Omit<FerramentaLista, "colaborador"> & { c_id: string | null; c_nome: string | null })[]>`
    select fe.id, fe.n_inventario, fe.nome, fe.categoria, fe.marca, fe.n_serie, fe.estado, fe.atribuida_em,
           c.id as c_id, c.nome as c_nome
      from ferramentas fe left join colaboradores c on c.id = fe.colaborador_id
     where true
       ${f.colaboradorId ? sql`and fe.colaborador_id = ${f.colaboradorId}` : sql``}
       ${f.armazem ? sql`and fe.colaborador_id is null` : sql``}
       ${f.categoria ? sql`and fe.categoria = ${f.categoria}` : sql``}
       ${q ? sql`and (fe.nome ilike ${padrao(q)} or fe.n_inventario ilike ${padrao(q)}
                      or fe.n_serie ilike ${padrao(q)} or fe.ref_produto ilike ${padrao(q)})` : sql``}
     order by fe.n_inventario nulls last`;
  return linhas.map(({ c_id, c_nome, ...r }) => ({ ...r, colaborador: c_id ? { id: c_id, nome: c_nome! } : null }));
}

export async function listarCategorias() {
  const r = await sql<{ categoria: string }[]>`select distinct categoria from ferramentas where categoria is not null order by 1`;
  return r.map((x) => x.categoria);
}

export type Ferramenta = {
  id: string; n_inventario: string | null; marca: string | null; nome: string; categoria: string | null;
  n_serie: string | null; ref_produto: string | null; garantia: string | null; data_compra: string | null;
  notas: string | null; estado: string; atribuida_em: string | null; colaborador: { id: string; nome: string } | null;
};

export async function obterFerramenta(id: string): Promise<Ferramenta | null> {
  if (!eUuid(id)) return null;
  const [f] = await sql<(Omit<Ferramenta, "colaborador"> & { c_id: string | null; c_nome: string | null })[]>`
    select fe.id, fe.n_inventario, fe.marca, fe.nome, fe.categoria, fe.n_serie, fe.ref_produto, fe.garantia,
           fe.data_compra, fe.notas, fe.estado, fe.atribuida_em, c.id as c_id, c.nome as c_nome
      from ferramentas fe left join colaboradores c on c.id = fe.colaborador_id where fe.id = ${id}`;
  if (!f) return null;
  const { c_id, c_nome, ...r } = f;
  return { ...r, colaborador: c_id ? { id: c_id, nome: c_nome! } : null };
}

/** Histórico. Um colaborador só vê os movimentos em que participou (como antes). */
export async function movimentosFerramenta(id: string, soDe?: string) {
  const r = await sql<{ id: string; tipo: string; notas: string | null; created_at: string; de: string | null; para: string | null; autor: string | null }[]>`
    select m.id, m.tipo, m.notas, m.created_at, d.nome as de, p.nome as para, a.nome as autor
      from movimentos_ferramenta m
      left join colaboradores d on d.id = m.de_colaborador_id
      left join colaboradores p on p.id = m.para_colaborador_id
      left join colaboradores a on a.id = m.criado_por
     where m.ferramenta_id = ${id}
       ${soDe ? sql`and (m.de_colaborador_id = ${soDe} or m.para_colaborador_id = ${soDe})` : sql``}
     order by m.created_at desc`;
  return r.map((m) => ({ ...m, de: m.de ? { nome: m.de } : null, para: m.para ? { nome: m.para } : null, autor: m.autor ? { nome: m.autor } : null }));
}

export type DadosFerramenta = {
  n_inventario: string | null; marca: string | null; nome: string; categoria: string | null; n_serie: string | null;
  ref_produto: string | null; garantia: string | null; data_compra: string | null; notas: string | null; estado: string;
};

export async function atualizarFerramenta(id: string, d: DadosFerramenta) {
  await sql`update ferramentas set ${sql(d)} where id = ${id}`;
}

export async function criarFerramenta(d: DadosFerramenta, autor: string) {
  return sql.begin(async (tx) => {
    const [f] = await tx<{ id: string }[]>`insert into ferramentas ${tx(d)} returning id`;
    await tx`insert into movimentos_ferramenta (ferramenta_id, tipo, notas, criado_por) values (${f.id}, 'registo', 'Criada na app', ${autor})`;
    return f.id;
  });
}

/**
 * Atribuir / transferir / devolver ao armazém (para = null).
 * Precisa de equipamentos.editar: em todas, ou só nas que tem consigo (âmbito próprio).
 */
export async function movimentarFerramentaBD(eu: Quem, ferramentaId: string, para: string | null, notas: string | null) {
  await sql.begin(async (tx) => {
    const [f] = await tx<{ colaborador_id: string | null }[]>`select colaborador_id from ferramentas where id = ${ferramentaId} for update`;
    if (!f) throw new ErroApp("Ferramenta não encontrada.");
    if (!pode(eu, "equipamentos", "editar", f.colaborador_id)) throw new ErroApp("Só pode transferir ferramentas que estão consigo.");
    if (para) {
      const [d] = await tx`select 1 from colaboradores where id = ${para} and ativo`;
      if (!d) throw new ErroApp("Colaborador de destino inválido.");
    }
    if (f.colaborador_id === para) return;
    const tipo = !para ? "devolucao" : !f.colaborador_id ? "atribuicao" : "transferencia";
    await tx`update ferramentas set colaborador_id = ${para}, atribuida_em = case when ${para}::uuid is null then null else now() end where id = ${ferramentaId}`;
    await tx`insert into movimentos_ferramenta (ferramenta_id, tipo, de_colaborador_id, para_colaborador_id, notas, criado_por)
             values (${ferramentaId}, ${tipo}, ${f.colaborador_id}, ${para}, ${notas}, ${eu.colaborador.id})`;
  });
}

export const ferramentasDoColaborador = (id: string) => sql<{
  id: string; n_inventario: string | null; marca: string | null; nome: string; categoria: string | null; n_serie: string | null; atribuida_em: string | null;
}[]>`select id, n_inventario, marca, nome, categoria, n_serie, atribuida_em from ferramentas where colaborador_id = ${id} order by n_inventario`;
