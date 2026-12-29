import "server-only";
import { sql } from "@/lib/db";
import { ErroApp } from "./erros";

// Férias e formações dos trabalhadores (H2P e subempreiteiros).

export type PessoaQas = { id: string; nome: string; empresa_id: string; empresa: string; ativo: boolean };

/** Trabalhadores ativos e, a pedido, outros já registados (inativos que ainda aparecem numa formação ou nas férias do ano). */
export const pessoasQas = (tambem: string[] = []) => sql<PessoaQas[]>`
  select c.id, c.nome, c.empresa_id, case when e.e_propria then 'H2P' else e.nome end as empresa, c.ativo
    from colaboradores c join empresas e on e.id = c.empresa_id
   where (c.ativo and (e.e_propria or e.ativa)) or c.id = any(${tambem})
   order by e.e_propria desc, e.nome, c.nome`;

// ---------- Férias ----------

export type Ferias = { id: string; colaborador_id: string; data_inicio: string; data_fim: string; notas: string | null };

export const feriasDoAno = (ano: number) => sql<Ferias[]>`
  select id, colaborador_id, data_inicio, data_fim, notas from ferias
   where data_inicio <= ${`${ano}-12-31`} and data_fim >= ${`${ano}-01-01`} order by data_inicio`;

const dia = (d: string) => d.split("-").reverse().join("/");

/** Marca o mesmo período a várias pessoas: tudo ou nada. */
export async function marcarFeriasBD(ids: string[], d: { data_inicio: string; data_fim: string; notas: string | null }, por: string) {
  await sql.begin(async (tx) => {
    // Bloqueia as pessoas para dois pedidos ao mesmo tempo não marcarem períodos sobrepostos.
    const ps = await tx`select id from colaboradores where id = any(${ids}) and ativo order by id for update`;
    if (ps.length !== ids.length) throw new ErroApp("Há trabalhadores inválidos ou inativos na seleção.");
    const [s] = await tx<{ nome: string; data_inicio: string; data_fim: string }[]>`
      select c.nome, f.data_inicio, f.data_fim from ferias f join colaboradores c on c.id = f.colaborador_id
       where f.colaborador_id = any(${ids}) and f.data_inicio <= ${d.data_fim} and f.data_fim >= ${d.data_inicio} order by c.nome limit 1`;
    if (s) throw new ErroApp(`${s.nome} já tem férias de ${dia(s.data_inicio)} a ${dia(s.data_fim)}. Nada foi marcado.`);
    await tx`insert into ferias ${tx(ids.map((colaborador_id) => ({ ...d, colaborador_id, criado_por: por })))}`;
  });
}

export async function retirarFeriasBD(id: string) {
  const r = await sql`delete from ferias where id = ${id}`;
  if (!r.count) throw new ErroApp("Essas férias já não existem.");
}

// ---------- Formações ----------

export type DadosFormacao = { nome: string; data_inicio: string; data_fim: string; horas: number; formador: string; certificado: boolean; notas: string | null };
export type Formacao = DadosFormacao & { id: string; trabalhadores: { id: string; nome: string; empresa_id: string }[] };

const SELECT_FORMACAO = () => sql`
  select f.id, f.nome, f.data_inicio, f.data_fim, f.horas::float8 as horas, f.formador, f.certificado, f.notas,
         coalesce((select json_agg(json_build_object('id', c.id, 'nome', c.nome, 'empresa_id', c.empresa_id) order by c.nome)
                     from formacao_trabalhadores ft join colaboradores c on c.id = ft.colaborador_id where ft.formacao_id = f.id), '[]') as trabalhadores
    from formacoes f`;

/** Formações que terminam no ano: é nesse ano que as horas contam. */
export const formacoesDoAno = (ano: number) => sql<Formacao[]>`
  ${SELECT_FORMACAO()} where f.data_fim between ${`${ano}-01-01`} and ${`${ano}-12-31`} order by f.data_inicio desc, f.nome`;

export const obterFormacao = async (id: string) => (await sql<Formacao[]>`${SELECT_FORMACAO()} where f.id = ${id}`)[0] ?? null;

export async function guardarFormacaoBD(id: string | null, d: DadosFormacao, ids: string[], por: string) {
  await sql.begin(async (tx) => {
    // Quem já estava na formação pode continuar, mesmo que entretanto tenha saído da empresa.
    const ps = await tx`select id from colaboradores c where id = any(${ids})
      and (ativo or exists (select 1 from formacao_trabalhadores ft where ft.formacao_id = ${id}::uuid and ft.colaborador_id = c.id))`;
    if (ps.length !== ids.length) throw new ErroApp("Há trabalhadores inválidos ou inativos na seleção.");
    let fid = id;
    if (fid) {
      const r = await tx`update formacoes set ${tx(d)} where id = ${fid}`;
      if (!r.count) throw new ErroApp("Essa formação já não existe.");
      await tx`delete from formacao_trabalhadores where formacao_id = ${fid}`;
    } else [{ id: fid }] = await tx<{ id: string }[]>`insert into formacoes ${tx({ ...d, criado_por: por })} returning id`;
    await tx`insert into formacao_trabalhadores ${tx(ids.map((colaborador_id) => ({ formacao_id: fid!, colaborador_id })))}`;
  });
}

export async function apagarFormacaoBD(id: string) {
  await sql`delete from formacoes where id = ${id}`;
}
