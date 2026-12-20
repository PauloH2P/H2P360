import "server-only";
import { sql } from "@/lib/db";
import type { Perfil } from "@/lib/permissoes";

export type Colaborador = {
  id: string; nome: string; email: string | null; telefone: string | null;
  perfil: Perfil; ativo: boolean; tem_conta: boolean;
  custo_hora?: number | null; categoria?: string | null;
  empresa_id: string; empresa: string; empresa_propria: boolean; nif?: string | null; notas?: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const eUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Lista mínima dos trabalhadores ativos (H2P e subempreiteiros), para escolher destino de transferências. */
export const listaColaboradores = () => sql<{ id: string; nome: string }[]>`
  select c.id, case when e.e_propria then c.nome else c.nome || ' (' || e.nome || ')' end as nome
    from colaboradores c join empresas e on e.id = c.empresa_id
   where c.ativo order by e.e_propria desc, e.nome, c.nome`;

export const listarColaboradores = (f: { empresaId?: string } = {}) => sql<(Colaborador & { n_ferramentas: number; n_viaturas: number })[]>`
  select c.id, c.nome, c.email, c.telefone, c.perfil_codigo as perfil, c.ativo, c.categoria,
         c.empresa_id, e.nome as empresa, e.e_propria as empresa_propria,
         exists (select 1 from contas ct where ct.colaborador_id = c.id) as tem_conta,
         (select count(*)::int from ferramentas f where f.colaborador_id = c.id) as n_ferramentas,
         (select count(*)::int from viaturas v where v.colaborador_id = c.id) as n_viaturas
    from colaboradores c join empresas e on e.id = c.empresa_id
   ${f.empresaId ? sql`where c.empresa_id = ${f.empresaId}` : sql``}
   order by e.e_propria desc, e.nome, c.nome`;

export async function obterColaborador(id: string) {
  if (!eUuid(id)) return null;
  const [c] = await sql<Colaborador[]>`
    select c.id, c.nome, c.email, c.telefone, c.perfil_codigo as perfil, c.ativo,
           exists (select 1 from contas ct where ct.colaborador_id = c.id) as tem_conta,
           c.custo_hora::float8 as custo_hora, c.categoria, c.nif, c.notas,
           c.empresa_id, e.nome as empresa, e.e_propria as empresa_propria
      from colaboradores c join empresas e on e.id = c.empresa_id where c.id = ${id}`;
  return c ?? null;
}

export type DadosColaborador = {
  nome: string; email: string | null; telefone: string | null; perfil: Perfil; ativo: boolean;
  custo_hora: number | null; categoria: string | null; empresa_id: string; nif: string | null; notas: string | null;
};

/** O campo antigo colaboradores.perfil (admin/colaborador) acompanha o novo até deixar de ser usado. */
const perfilAntigo = (p: Perfil) => (p === "ADMIN" ? "admin" : "colaborador");

export async function alterarPerfil(id: string, p: Perfil) {
  await sql`update colaboradores set perfil_codigo = ${p}, perfil = ${perfilAntigo(p)} where id = ${id}`;
}

export async function guardarColaboradorBD(id: string | null, d: DadosColaborador) {
  const linha = { ...d, perfil_codigo: d.perfil, perfil: perfilAntigo(d.perfil) };
  if (id) {
    await sql`update colaboradores set ${sql(linha)} where id = ${id}`;
    return id;
  }
  const [c] = await sql<{ id: string }[]>`insert into colaboradores ${sql(linha)} returning id`;
  return c.id;
}

export async function mudarEmpresaBD(ids: string[], empresaId: string) {
  const r = await sql`update colaboradores set empresa_id = ${empresaId} where id = any(${ids}::uuid[]) and empresa_id <> ${empresaId}`;
  return r.count;
}

/** Contas para a página Utilizadores. */
export const listarUtilizadores = () => sql<(Colaborador & {
  ultimo_acesso: string | null; bloqueada: boolean; sessoes_ativas: number;
})[]>`
  select c.id, c.nome, c.email, c.telefone, c.perfil_codigo as perfil, c.ativo,
         ct.colaborador_id is not null as tem_conta,
         ct.ultimo_acesso,
         coalesce(ct.bloqueada_ate > now(), false) as bloqueada,
         (select count(*)::int from sessoes s where s.colaborador_id = c.id and s.expira_em > now()) as sessoes_ativas
    from colaboradores c left join contas ct on ct.colaborador_id = c.id
   order by c.nome`;
