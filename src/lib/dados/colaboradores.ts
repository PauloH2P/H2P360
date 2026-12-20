import "server-only";
import { sql } from "@/lib/db";
import type { Perfil } from "@/lib/permissoes";

export type Colaborador = {
  id: string; nome: string; email: string | null; telefone: string | null;
  perfil: Perfil; ativo: boolean; tem_conta: boolean;
  custo_hora?: number | null; categoria?: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const eUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Lista mínima (id, nome) dos colaboradores ativos, para escolher destino de transferências. */
export const listaColaboradores = () =>
  sql<{ id: string; nome: string }[]>`select id, nome from colaboradores where ativo order by nome`;

export const listarColaboradores = () => sql<(Colaborador & { n_ferramentas: number })[]>`
  select c.id, c.nome, c.email, c.telefone, c.perfil_codigo as perfil, c.ativo,
         exists (select 1 from contas ct where ct.colaborador_id = c.id) as tem_conta,
         (select count(*)::int from ferramentas f where f.colaborador_id = c.id) as n_ferramentas
    from colaboradores c order by c.nome`;

export async function obterColaborador(id: string) {
  if (!eUuid(id)) return null;
  const [c] = await sql<Colaborador[]>`
    select c.id, c.nome, c.email, c.telefone, c.perfil_codigo as perfil, c.ativo,
           exists (select 1 from contas ct where ct.colaborador_id = c.id) as tem_conta,
           c.custo_hora::float8 as custo_hora, c.categoria
      from colaboradores c where c.id = ${id}`;
  return c ?? null;
}

export type DadosColaborador = {
  nome: string; email: string | null; telefone: string | null; perfil: Perfil; ativo: boolean;
  custo_hora: number | null; categoria: string | null;
};

/** O campo antigo colaboradores.perfil (admin/colaborador) acompanha o novo até deixar de ser usado. */
const perfilAntigo = (p: Perfil) => (p === "ADMIN" ? "admin" : "colaborador");

export async function alterarPerfil(id: string, p: Perfil) {
  await sql`update colaboradores set perfil_codigo = ${p}, perfil = ${perfilAntigo(p)} where id = ${id}`;
}

export async function guardarColaboradorBD(id: string | null, d: DadosColaborador) {
  if (id) {
    await sql`update colaboradores set nome = ${d.nome}, email = ${d.email}, telefone = ${d.telefone},
              perfil_codigo = ${d.perfil}, perfil = ${perfilAntigo(d.perfil)}, ativo = ${d.ativo},
              custo_hora = ${d.custo_hora}, categoria = ${d.categoria} where id = ${id}`;
  } else {
    await sql`insert into colaboradores (nome, email, telefone, perfil_codigo, perfil, ativo, custo_hora, categoria)
              values (${d.nome}, ${d.email}, ${d.telefone}, ${d.perfil}, ${perfilAntigo(d.perfil)}, ${d.ativo}, ${d.custo_hora}, ${d.categoria})`;
  }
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
