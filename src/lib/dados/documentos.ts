import "server-only";
import { sql } from "@/lib/db";

export type Entidade = "obra" | "empresa" | "colaborador" | "trabalhador";
export const NOMES_ENTIDADE: Record<Entidade, string> = {
  obra: "Obra", empresa: "Empresa", colaborador: "Colaborador H2P", trabalhador: "Trabalhador de subempreiteiro",
};
export const eEntidade = (v: unknown): v is Entidade => typeof v === "string" && v in NOMES_ENTIDADE;

export type TipoDocumento = { codigo: string; nome: string; aplica_a: "obra" | "empresa" | "pessoa"; tem_validade: boolean };

export const tiposDocumento = () =>
  sql<TipoDocumento[]>`select codigo, nome, aplica_a, tem_validade from tipos_documento where ativo order by aplica_a, ordem, nome`;

export type Documento = {
  id: string; tipo_codigo: string; tipo: string; descricao: string | null; link: string | null; nome_ficheiro: string | null;
  data_emissao: string | null; data_validade: string | null; notas: string | null; criado_em: string;
  entidade: Entidade; entidade_id: string; entidade_nome: string; empresa_id: string | null; empresa_nome: string | null;
  colaborador_id: string | null;
};

const SELECT = () => sql`
  select d.id, d.tipo_codigo, td.nome as tipo, d.descricao, d.link, d.nome_ficheiro, d.data_emissao, d.data_validade, d.notas, d.criado_em,
         case when d.obra_id is not null then 'obra' when d.empresa_id is not null then 'empresa'
              when d.colaborador_id is not null then 'colaborador' else 'trabalhador' end as entidade,
         coalesce(d.obra_id, d.empresa_id, d.colaborador_id, d.trabalhador_id) as entidade_id,
         coalesce(o.codigo || ' · ' || o.nome, e.nome, c.nome, w.nome) as entidade_nome,
         coalesce(e.id, we.id) as empresa_id, coalesce(e.nome, we.nome) as empresa_nome, d.colaborador_id
    from documentos d
    join tipos_documento td on td.codigo = d.tipo_codigo
    left join obras o on o.id = d.obra_id
    left join empresas e on e.id = d.empresa_id
    left join colaboradores c on c.id = d.colaborador_id
    left join trabalhadores w on w.id = d.trabalhador_id
    left join empresas we on we.id = w.empresa_id`;

/** Lista de documentos. soColaborador = âmbito próprio (só os documentos da própria pessoa). */
export async function listarDocumentos(f: {
  soColaborador?: string; entidade?: Entidade; estado?: "expirado" | "a_expirar" | "ok" | "sem_validade";
}) {
  return sql<Documento[]>`
    ${SELECT()}
     where true
       ${f.soColaborador ? sql`and d.colaborador_id = ${f.soColaborador}` : sql``}
       ${f.entidade === "obra" ? sql`and d.obra_id is not null` : sql``}
       ${f.entidade === "empresa" ? sql`and d.empresa_id is not null` : sql``}
       ${f.entidade === "colaborador" ? sql`and d.colaborador_id is not null` : sql``}
       ${f.entidade === "trabalhador" ? sql`and d.trabalhador_id is not null` : sql``}
       ${f.estado === "expirado" ? sql`and d.data_validade < current_date` : sql``}
       ${f.estado === "a_expirar" ? sql`and d.data_validade between current_date and current_date + 30` : sql``}
       ${f.estado === "ok" ? sql`and d.data_validade > current_date + 30` : sql``}
       ${f.estado === "sem_validade" ? sql`and d.data_validade is null` : sql``}
     order by d.data_validade nulls last, entidade_nome`;
}

/** Documentos de uma obra, de uma empresa (inclui os dos seus trabalhadores) ou de um colaborador. */
export async function documentosDe(ent: "obra" | "empresa" | "colaborador", id: string) {
  return sql<Documento[]>`
    ${SELECT()}
     where ${ent === "obra" ? sql`d.obra_id = ${id}` : ent === "colaborador" ? sql`d.colaborador_id = ${id}` : sql`(d.empresa_id = ${id} or w.empresa_id = ${id})`}
     order by d.data_validade nulls last, td.ordem`;
}

/** Contagens para o dashboard e o topo da página. */
export async function contarValidades(soColaborador?: string) {
  const [r] = await sql<{ expirados: number; a_expirar: number }[]>`
    select count(*) filter (where data_validade < current_date)::int as expirados,
           count(*) filter (where data_validade between current_date and current_date + 30)::int as a_expirar
      from documentos ${soColaborador ? sql`where colaborador_id = ${soColaborador}` : sql``}`;
  return r;
}

export type DadosDocumento = {
  tipo_codigo: string; entidade: Entidade; entidade_id: string; descricao: string | null; link: string | null;
  nome_ficheiro: string | null; data_emissao: string | null; data_validade: string | null; notas: string | null;
};

const COLUNA: Record<Entidade, string> = { obra: "obra_id", empresa: "empresa_id", colaborador: "colaborador_id", trabalhador: "trabalhador_id" };

export async function criarDocumento(d: DadosDocumento, por: string) {
  const { entidade, entidade_id, ...resto } = d;
  await sql`insert into documentos ${sql({ ...resto, [COLUNA[entidade]]: entidade_id, criado_por: por })}`;
}

export const obterDocumento = async (id: string) => (await sql<Documento[]>`${SELECT()} where d.id = ${id}`)[0] ?? null;

export async function apagarDocumento(id: string) {
  await sql`delete from documentos where id = ${id}`;
}

/** Para escolher num formulário: pessoas com documentos (colaboradores H2P e trabalhadores dos subempreiteiros). */
export const pessoasParaDocumentos = () => sql<{ id: string; nome: string; entidade: "colaborador" | "trabalhador"; empresa: string | null }[]>`
  select * from (
    select id, nome, 'colaborador' as entidade, null::text as empresa from colaboradores where ativo
    union all
    select w.id, w.nome, 'trabalhador', e.nome from trabalhadores w join empresas e on e.id = w.empresa_id where w.ativo and e.ativa
  ) p order by empresa nulls first, nome`;
