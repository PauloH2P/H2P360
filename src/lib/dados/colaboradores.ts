import "server-only";
import { sql } from "@/lib/db";
import { podeTodos, type Perfil, type Quem } from "@/lib/permissoes";
import type { CampoLido } from "@/lib/qas";

export type Colaborador = {
  id: string; nome: string; email: string | null; telefone: string | null;
  perfil: Perfil; ativo: boolean; tem_conta: boolean;
  custo_hora?: number | null; categoria?: string | null;
  empresa_id: string; empresa: string; empresa_propria: boolean; nif?: string | null; notas?: string | null;
} & Partial<FichaTrabalhador>;

/** Campos da ficha do trabalhador (migração 0015). Datas como texto AAAA-MM-DD. */
export type FichaTrabalhador = {
  morada: string | null; localidade: string | null; codigo_postal: string | null; niss: string | null; funcao: string | null;
  num_utente: string | null; cc_numero: string | null; cc_validade: string | null; passaporte_numero: string | null;
  passaporte_validade: string | null; tr_numero: string | null; tr_validade: string | null; nacionalidade: string | null;
  data_nascimento: string | null; email_pessoal: string | null; iban: string | null; contacto_emergencia: string | null;
  parentesco: string | null; num_mecanografico: string | null; hab_9ano: boolean; hab_12ano: boolean; hab_ens_superior: boolean;
  curso: string | null; estado_civil: string | null; cargo: string | null; data_admissao: string | null; email_empresa: string | null;
  data_saida: string | null; contacto_empresa: string | null;
};
export const CAMPOS_FICHA = [
  "morada", "localidade", "codigo_postal", "niss", "funcao", "num_utente", "cc_numero", "cc_validade", "passaporte_numero",
  "passaporte_validade", "tr_numero", "tr_validade", "nacionalidade", "data_nascimento", "email_pessoal", "iban",
  "contacto_emergencia", "parentesco", "num_mecanografico", "hab_9ano", "hab_12ano", "hab_ens_superior", "curso",
  "estado_civil", "cargo", "data_admissao", "email_empresa", "data_saida", "contacto_empresa",
] as const satisfies readonly (keyof FichaTrabalhador)[];
const DATAS = ["cc_validade", "passaporte_validade", "tr_validade", "data_nascimento", "data_admissao", "data_saida"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const eUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Lista mínima dos trabalhadores ativos (H2P e subempreiteiros), para escolher destino de transferências. */
export const listaColaboradores = () => sql<{ id: string; nome: string }[]>`
  select c.id, case when e.e_propria then c.nome else c.nome || ' (' || e.nome || ')' end as nome
    from colaboradores c join empresas e on e.id = c.empresa_id
   where c.ativo order by e.e_propria desc, e.nome, c.nome`;

export function listarColaboradores(f: { empresaId?: string; texto?: string } = {}) {
  const t = f.texto ? `%${f.texto.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql<(Colaborador & { n_ferramentas: number; n_viaturas: number; n_obras: number })[]>`
  select c.id, c.nome, c.email, c.telefone, c.perfil_codigo as perfil, c.ativo, c.categoria, c.nif, c.niss,
         c.cc_numero, to_char(c.cc_validade, 'YYYY-MM-DD') as cc_validade, c.tr_numero, to_char(c.tr_validade, 'YYYY-MM-DD') as tr_validade,
         c.passaporte_numero, to_char(c.passaporte_validade, 'YYYY-MM-DD') as passaporte_validade,
         (select count(*)::int from obra_trabalhadores ot where ot.colaborador_id = c.id) as n_obras,
         c.empresa_id, e.nome as empresa, e.e_propria as empresa_propria,
         exists (select 1 from contas ct where ct.colaborador_id = c.id) as tem_conta,
         (select count(*)::int from ferramentas f where f.colaborador_id = c.id) as n_ferramentas,
         (select count(*)::int from viaturas v where v.colaborador_id = c.id) as n_viaturas
    from colaboradores c join empresas e on e.id = c.empresa_id
   where true
   ${f.empresaId ? sql`and c.empresa_id = ${f.empresaId}` : sql``}
   ${t ? sql`and (c.nome ilike ${t} or c.nif ilike ${t} or c.categoria ilike ${t})` : sql``}
   order by c.ativo desc, e.e_propria desc, e.nome, c.nome`;
}

export async function obterColaborador(id: string) {
  if (!eUuid(id)) return null;
  const [c] = await sql<Colaborador[]>`
    select c.id, c.nome, c.email, c.telefone, c.perfil_codigo as perfil, c.ativo,
           exists (select 1 from contas ct where ct.colaborador_id = c.id) as tem_conta,
           c.custo_hora::float8 as custo_hora, c.categoria, c.nif, c.notas,
           c.empresa_id, e.nome as empresa, e.e_propria as empresa_propria,
           ${sql.unsafe(CAMPOS_FICHA.map((k) => (DATAS.includes(k) ? `to_char(c.${k}, 'YYYY-MM-DD') as ${k}` : `c.${k}`)).join(", "))}
      from colaboradores c join empresas e on e.id = c.empresa_id where c.id = ${id}`;
  return c ?? null;
}

/** Quem edita a ficha: Trabalhadores > gerir, ou Empresas > editar nos trabalhadores dos subempreiteiros. O IBAN exige também Utilizadores > gerir. */
export const podeAlterarFicha = (q: Quem, c: { empresa_propria: boolean }): "tudo" | "dados" | null =>
  !podeTodos(q, "trabalhadores", "gerir") && (c.empresa_propria || !podeTodos(q, "empresas", "editar")) ? null
    : podeTodos(q, "utilizadores", "gerir") ? "tudo" : "dados";

/** Grava na ficha os dados lidos de um documento. Os nomes dos campos vêm de CAMPOS_LIDOS, nunca do browser. */
export async function preencherFichaBD(id: string, d: Partial<Record<CampoLido, string>>) {
  await sql`update colaboradores set ${sql(d)} where id = ${id}`;
}

export type DadosColaborador = {
  nome: string; email: string | null; telefone: string | null; perfil: Perfil; ativo: boolean;
  custo_hora: number | null; categoria: string | null; empresa_id: string; nif: string | null; notas: string | null;
} & FichaTrabalhador;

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
