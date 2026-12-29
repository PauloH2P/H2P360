import "server-only";
import { sql } from "@/lib/db";
import { podeTodos, type Modulo, type Quem } from "@/lib/permissoes";
import { eUuid } from "./colaboradores";

export type Tipo = "cliente" | "subempreiteiro";

export type EmpresaLista = {
  id: string; nome: string; nif: string | null; localidade: string | null; email: string | null; telefone: string | null;
  e_cliente: boolean; e_dono_obra: boolean; e_subempreiteiro: boolean; e_propria: boolean; ativa: boolean;
  n_obras: number; n_trabalhadores: number; docs_expirados: number; docs_a_expirar: number;
};

export async function listarEmpresas(tipo: Tipo, f: { texto?: string; inativas?: boolean }) {
  const t = f.texto ? `%${f.texto.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql<EmpresaLista[]>`
    select e.id, e.nome, e.nif, e.localidade, e.email, e.telefone, e.e_cliente, e.e_dono_obra, e.e_subempreiteiro, e.e_propria, e.ativa,
           (select count(*)::int from obras o where o.cliente_id = e.id or o.dono_obra_id = e.id)
             + (select count(*)::int from obra_empresas oe where oe.empresa_id = e.id) as n_obras,
           (select count(*)::int from colaboradores w where w.empresa_id = e.id and w.ativo) as n_trabalhadores,
           (select count(*)::int from documentos_todos d left join colaboradores w on d.entidade = 'trabalhador' and w.id = d.entidade_id
             where ((d.entidade = 'subempreiteiro' and d.entidade_id = e.id) or w.empresa_id = e.id) and d.data_validade < current_date) as docs_expirados,
           (select count(*)::int from documentos_todos d join tipos_documento td on td.codigo = d.tipo_codigo
              left join colaboradores w on d.entidade = 'trabalhador' and w.id = d.entidade_id
             where ((d.entidade = 'subempreiteiro' and d.entidade_id = e.id) or w.empresa_id = e.id)
               and d.data_validade between current_date and current_date + td.dias_aviso) as docs_a_expirar
      from empresas e
     where ${tipo === "cliente" ? sql`(e.e_cliente or e.e_dono_obra)` : sql`(e.e_subempreiteiro or e.e_propria)`}
       ${f.inativas ? sql`` : sql`and e.ativa`}
       ${t ? sql`and (e.nome ilike ${t} or e.nif ilike ${t} or e.localidade ilike ${t})` : sql``}
     order by ${tipo === "cliente" ? sql`` : sql`e.e_propria desc,`} e.nome`;
}

export type Empresa = {
  id: string; nome: string; nif: string | null; morada: string | null; codigo_postal: string | null; localidade: string | null;
  email: string | null; telefone: string | null; contacto: string | null; e_cliente: boolean; e_dono_obra: boolean;
  e_subempreiteiro: boolean; alvara: string | null; custo_hora: number | null; ativa: boolean; notas: string | null;
  e_propria?: boolean;
};

export async function obterEmpresa(id: string): Promise<Empresa | null> {
  if (!eUuid(id)) return null;
  const [e] = await sql<Empresa[]>`
    select id, nome, nif, morada, codigo_postal, localidade, email, telefone, contacto, e_cliente, e_dono_obra, e_subempreiteiro,
           alvara, custo_hora::float8 as custo_hora, ativa, notas, e_propria from empresas where id = ${id}`;
  return e ?? null;
}

export type DadosEmpresa = Omit<Empresa, "id" | "e_propria">;

/** A empresa própria (H2P), a que pertencem os colaboradores da casa. */
export const empresaPropria = async () =>
  (await sql<{ id: string; nome: string }[]>`select id, nome from empresas where e_propria`)[0] ?? null;

/** Empresas a que um trabalhador pode pertencer: a própria e os subempreiteiros ativos. */
export const empresasDeTrabalhadores = () => sql<{ id: string; nome: string; e_propria: boolean }[]>`
  select id, nome, e_propria from empresas where e_propria or (e_subempreiteiro and ativa) order by e_propria desc, nome`;

export async function criarEmpresa(d: DadosEmpresa, por: string) {
  const [e] = await sql<{ id: string }[]>`insert into empresas ${sql({ ...d, criado_por: por })} returning id`;
  return e.id;
}

export async function atualizarEmpresa(id: string, d: DadosEmpresa) {
  await sql`update empresas set ${sql(d)} where id = ${id}`;
}

/** Clientes com NIF, para reconhecer quem enviou um pedido. */
export const clientesParaReconhecer = () => sql<{ id: string; nome: string; nif: string | null }[]>`select id, nome, nif from empresas where ativa and e_cliente`;

/** Para escolher num formulário. */
export const empresasParaEscolher = (tipo: "cliente" | "dono" | "sub") => sql<{ id: string; nome: string }[]>`
  select id, nome from empresas
   where ativa and ${tipo === "cliente" ? sql`e_cliente` : tipo === "dono" ? sql`(e_dono_obra or e_cliente)` : sql`e_subempreiteiro`}
   order by nome`;

export const obrasDaEmpresa = (id: string) => sql<{ id: string; codigo: string; nome: string; estado: string; papel: string }[]>`
  select o.id, o.codigo, o.nome, o.estado,
         case when o.cliente_id = ${id} then 'Cliente' when o.dono_obra_id = ${id} then 'Dono de obra' else 'Subempreiteiro' end as papel
    from obras o
   where o.cliente_id = ${id} or o.dono_obra_id = ${id}
      or exists (select 1 from obra_empresas oe where oe.obra_id = o.id and oe.empresa_id = ${id})
   order by o.codigo desc`;

// ---------- Trabalhadores (colaboradores de uma empresa) ----------

export type Trabalhador = {
  id: string; empresa_id: string; nome: string; nif: string | null; categoria: string | null;
  custo_hora: number | null; ativo: boolean; tem_conta: boolean;
};

export const trabalhadoresDaEmpresa = (empresaId: string) => sql<Trabalhador[]>`
  select c.id, c.empresa_id, c.nome, c.nif, c.categoria, c.custo_hora::float8 as custo_hora, c.ativo,
         exists (select 1 from contas ct where ct.colaborador_id = c.id) as tem_conta
    from colaboradores c where c.empresa_id = ${empresaId} order by c.ativo desc, c.nome`;

/** Trabalhadores ativos de várias empresas, com o que cada um tem atribuído. */
export type TrabalhadorResumo = {
  id: string; empresa_id: string; nome: string; categoria: string | null; perfil: string; tem_conta: boolean;
  viaturas: string[]; n_ferramentas: number; docs_expirados: number;
};
export const trabalhadoresDasEmpresas = (ids: string[]) => sql<TrabalhadorResumo[]>`
  select c.id, c.empresa_id, c.nome, c.categoria, c.perfil_codigo as perfil, exists (select 1 from contas ct where ct.colaborador_id = c.id) as tem_conta,
         array(select v.matricula from viaturas v where v.colaborador_id = c.id order by v.matricula) as viaturas,
         (select count(*)::int from ferramentas f where f.colaborador_id = c.id) as n_ferramentas,
         (select count(*)::int from documentos_todos d where d.entidade = 'trabalhador' and d.entidade_id = c.id and d.data_validade < current_date) as docs_expirados
    from colaboradores c where c.ativo and c.empresa_id = any(${ids}) order by c.nome`;

/** A ficha serve clientes (página Clientes) e subempreiteiros (página Empresas): conta a permissão da página de cada tipo que a empresa tem. */
type TiposEmpresa = Pick<Empresa, "e_cliente" | "e_dono_obra" | "e_subempreiteiro"> & { e_propria?: boolean };
const modulosDaEmpresa = (e: TiposEmpresa): Modulo[] => {
  const m: Modulo[] = [];
  if (e.e_subempreiteiro || e.e_propria) m.push("empresas");
  if (e.e_cliente || e.e_dono_obra) m.push("clientes");
  return m.length ? m : ["empresas"];
};
export const podeVerEmpresa = (q: Quem, e: TiposEmpresa) => modulosDaEmpresa(e).some((m) => podeTodos(q, m, "ver"));
/** Alterar os dados comuns exige a permissão de todos os tipos que a empresa tem. */
export const podeNaEmpresa = (q: Quem, e: TiposEmpresa, acao: "criar" | "editar") => modulosDaEmpresa(e).every((m) => podeTodos(q, m, acao));
