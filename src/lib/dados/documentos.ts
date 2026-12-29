import "server-only";
import { sql } from "@/lib/db";

/** De quem é o documento. Cada um tem a sua tabela: documentos_obra, documentos_subempreiteiro, documentos_trabalhador. */
export type Entidade = "obra" | "subempreiteiro" | "trabalhador";
export const NOMES_ENTIDADE: Record<Entidade, string> = { obra: "Obra", subempreiteiro: "Subempreiteiro", trabalhador: "Trabalhador" };
export const eEntidade = (v: unknown): v is Entidade => typeof v === "string" && v in NOMES_ENTIDADE;

const TABELA: Record<Entidade, { tabela: string; coluna: string }> = {
  obra: { tabela: "documentos_obra", coluna: "obra_id" },
  subempreiteiro: { tabela: "documentos_subempreiteiro", coluna: "empresa_id" },
  trabalhador: { tabela: "documentos_trabalhador", coluna: "colaborador_id" },
};

export type TipoDocumento = {
  codigo: string; nome: string; aplica_a: Entidade; tem_validade: boolean; dias_aviso: number; obrigatorio: boolean;
  ordem: number; ativo: boolean;
};

export const tiposDocumento = (todos = false) => sql<TipoDocumento[]>`
  select codigo, nome, aplica_a, tem_validade, dias_aviso, obrigatorio, ordem, ativo from tipos_documento
   ${todos ? sql`` : sql`where ativo`} order by aplica_a, ordem, nome`;

export async function guardarTipoBD(d: Omit<TipoDocumento, "ativo"> & { ativo: boolean }, novo: boolean) {
  if (novo) await sql`insert into tipos_documento ${sql(d)}`;
  else {
    const { codigo, ...resto } = d;
    await sql`update tipos_documento set ${sql(resto)} where codigo = ${codigo}`;
  }
}

export type Documento = {
  id: string; tipo_codigo: string; tipo: string; descricao: string | null; link: string | null; nome_ficheiro: string | null;
  data_emissao: string | null; data_validade: string | null; dias_aviso: number; notas: string | null; criado_em: string;
  entidade: Entidade; entidade_id: string; entidade_nome: string; empresa_id: string | null; empresa_nome: string | null;
  origem: "documento" | "ficha"; ativo: boolean;
};

// empresa_id: a do subempreiteiro, ou a do trabalhador quando não é da empresa própria.
const SELECT = () => sql`
  select d.id, d.tipo_codigo, td.nome as tipo, d.descricao, d.link, d.nome_ficheiro, d.data_emissao, d.data_validade, td.dias_aviso,
         d.notas, d.criado_em, d.entidade, d.entidade_id, d.origem, d.ativo,
         coalesce(o.codigo || ' · ' || o.nome, e.nome, c.nome) as entidade_nome,
         coalesce(e.id, case when not ce.e_propria then ce.id end) as empresa_id,
         coalesce(e.nome, case when not ce.e_propria then ce.nome end) as empresa_nome
    from documentos_todos d
    join tipos_documento td on td.codigo = d.tipo_codigo
    left join obras o on d.entidade = 'obra' and o.id = d.entidade_id
    left join empresas e on d.entidade = 'subempreiteiro' and e.id = d.entidade_id
    left join colaboradores c on d.entidade = 'trabalhador' and c.id = d.entidade_id
    left join empresas ce on ce.id = c.empresa_id`;

const ESTADO = (estado?: string) =>
  estado === "expirado" ? sql`and d.data_validade < current_date`
  : estado === "a_expirar" ? sql`and d.data_validade between current_date and current_date + td.dias_aviso`
  : estado === "ok" ? sql`and d.data_validade > current_date + td.dias_aviso`
  : estado === "sem_validade" ? sql`and d.data_validade is null` : sql``;

/** Lista de documentos. soColaborador = âmbito próprio (só os documentos da própria pessoa). */
export async function listarDocumentos(f: {
  soColaborador?: string; entidade?: Entidade; estado?: "expirado" | "a_expirar" | "ok" | "sem_validade";
}) {
  return sql<Documento[]>`
    ${SELECT()}
     where true
       ${f.soColaborador ? sql`and d.entidade = 'trabalhador' and d.entidade_id = ${f.soColaborador}` : sql``}
       ${f.entidade ? sql`and d.entidade = ${f.entidade}` : sql``}
       ${ESTADO(f.estado)}
     order by d.ativo desc, d.data_validade nulls last, entidade_nome`;
}

/** Documentos de uma obra, de um subempreiteiro (inclui os dos seus trabalhadores) ou de um trabalhador. */
export async function documentosDe(ent: Entidade, id: string) {
  return sql<Documento[]>`
    ${SELECT()}
     where ${ent === "subempreiteiro" ? sql`(e.id = ${id} or c.empresa_id = ${id})` : sql`d.entidade = ${ent} and d.entidade_id = ${id}`}
     order by d.ativo desc, d.data_validade nulls last, td.ordem`;
}

/** Tipos obrigatórios que faltam (ou cujo último documento expirou) a um subempreiteiro ou trabalhador. */
export async function obrigatoriosEmFalta(ent: "subempreiteiro" | "trabalhador", id: string) {
  return sql<{ codigo: string; nome: string; expirado: boolean }[]>`
    select td.codigo, td.nome, exists (select 1 from documentos_todos d where d.ativo and d.tipo_codigo = td.codigo and d.entidade = ${ent} and d.entidade_id = ${id}) as expirado
      from tipos_documento td
     where td.ativo and td.obrigatorio and td.aplica_a = ${ent}
       -- O cartão de cidadão também se cumpre com título de residência ou passaporte válidos (trabalhadores estrangeiros).
       and not exists (select 1 from documentos_todos d
                        where d.ativo and (d.tipo_codigo = td.codigo or (td.codigo = 'cartao_cidadao' and d.tipo_codigo in ('titulo_residencia', 'passaporte')))
                          and d.entidade = ${ent} and d.entidade_id = ${id}
                          and (d.data_validade is null or d.data_validade >= current_date))
     order by td.ordem`;
}

export type EmFalta = { entidade: Entidade; entidade_id: string; entidade_nome: string; empresa_nome: string | null; tipo: string };

/** Documentos obrigatórios que nunca foram entregues: obras por fechar, subempreiteiros e trabalhadores ativos. Os expirados estão na lista de documentos. */
export const documentosEmFalta = (entidade?: Entidade) => sql<EmFalta[]>`
  select x.entidade, x.id as entidade_id, x.nome as entidade_nome, x.empresa as empresa_nome, td.nome as tipo
    from (
      select 'obra' as entidade, id, codigo || ' · ' || nome as nome, null as empresa from obras where estado in ('em_preparacao', 'em_curso')
      union all select 'subempreiteiro', id, nome, null from empresas where e_subempreiteiro and ativa
      union all select 'trabalhador', c.id, c.nome, e.nome from colaboradores c join empresas e on e.id = c.empresa_id where c.ativo and e.ativa
    ) x join tipos_documento td on td.aplica_a = x.entidade and td.ativo and td.obrigatorio
   where not exists (select 1 from documentos_todos d where d.ativo and d.entidade = x.entidade and d.entidade_id = x.id
                       and (d.tipo_codigo = td.codigo or (td.codigo = 'cartao_cidadao' and d.tipo_codigo in ('titulo_residencia', 'passaporte'))))
     ${entidade ? sql`and x.entidade = ${entidade}` : sql``}
   order by x.entidade, x.nome, td.ordem`;

/** Contagens para o dashboard e o topo da página. */
export async function contarValidades(soColaborador?: string) {
  const [r] = await sql<{ expirados: number; a_expirar: number }[]>`
    select count(*) filter (where d.data_validade < current_date)::int as expirados,
           count(*) filter (where d.data_validade between current_date and current_date + td.dias_aviso)::int as a_expirar
      from documentos_todos d join tipos_documento td on td.codigo = d.tipo_codigo
     where d.ativo ${soColaborador ? sql`and d.entidade = 'trabalhador' and d.entidade_id = ${soColaborador}` : sql``}`;
  return r;
}

export type DadosDocumento = {
  tipo_codigo: string; entidade: Entidade; entidade_id: string; descricao: string | null; link: string | null;
  nome_ficheiro: string | null; data_emissao: string | null; data_validade: string | null; notas: string | null;
};

/**
 * Regista um documento. Com `substituir`, os ativos do mesmo tipo e do mesmo dono passam a inativos, menos os que
 * tiverem uma validade posterior (o documento que entra é mais antigo). Devolve quantos passaram a inativos.
 */
export async function criarDocumento(d: DadosDocumento, por: string, substituir = false): Promise<number> {
  const { entidade, entidade_id, ...resto } = d;
  const t = TABELA[entidade];
  return sql.begin(async (tx) => {
    const antigos = substituir ? await tx`
      update ${tx(t.tabela)} set ativo = false where ${tx(t.coluna)} = ${entidade_id} and tipo_codigo = ${d.tipo_codigo} and ativo
         and (data_validade is null or ${d.data_validade}::date is null or data_validade <= ${d.data_validade}::date)` : null;
    await tx`insert into ${tx(t.tabela)} ${tx({ ...resto, [t.coluna]: entidade_id, criado_por: por })}`;
    return antigos?.count ?? 0;
  });
}

export async function mudarAtivoBD(d: { id: string; entidade: Entidade }, ativo: boolean) {
  await sql`update ${sql(TABELA[d.entidade].tabela)} set ativo = ${ativo} where id = ${d.id}`;
}

export const obterDocumento = async (id: string) => (await sql<Documento[]>`${SELECT()} where d.id = ${id}`)[0] ?? null;

export async function apagarDocumento(d: { id: string; entidade: Entidade }) {
  await sql`delete from ${sql(TABELA[d.entidade].tabela)} where id = ${d.id}`;
}

/** Todos os donos possíveis, com NIF, para reconhecer de quem é um documento lido. Só para o servidor. */
export const donosParaReconhecer = () => sql<{ entidade: Entidade; id: string; nome: string; nif: string | null; codigo: string | null }[]>`
  select 'obra' as entidade, id, nome, null as nif, codigo from obras where estado <> 'fechada'
  union all select 'subempreiteiro', id, nome, nif, null from empresas where e_subempreiteiro and ativa
  union all select 'trabalhador', c.id, c.nome, c.nif, null from colaboradores c join empresas e on e.id = c.empresa_id where c.ativo and e.ativa`;

/** Para escolher num formulário: trabalhadores ativos (H2P e subempreiteiros). */
export const pessoasParaDocumentos = () => sql<{ id: string; nome: string; empresa: string | null }[]>`
  select c.id, c.nome, case when e.e_propria then null else e.nome end as empresa
    from colaboradores c join empresas e on e.id = c.empresa_id
   where c.ativo and e.ativa
   order by e.e_propria desc, e.nome, c.nome`;
