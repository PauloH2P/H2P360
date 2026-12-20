import "server-only";
import { sql } from "@/lib/db";
import { eUuid } from "./colaboradores";

export type Tipo = "cliente" | "subempreiteiro";

export type EmpresaLista = {
  id: string; nome: string; nif: string | null; localidade: string | null; email: string | null; telefone: string | null;
  e_cliente: boolean; e_dono_obra: boolean; e_subempreiteiro: boolean; ativa: boolean;
  n_obras: number; n_trabalhadores: number; docs_expirados: number; docs_a_expirar: number;
};

export async function listarEmpresas(tipo: Tipo, f: { texto?: string; inativas?: boolean }) {
  const t = f.texto ? `%${f.texto.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql<EmpresaLista[]>`
    select e.id, e.nome, e.nif, e.localidade, e.email, e.telefone, e.e_cliente, e.e_dono_obra, e.e_subempreiteiro, e.ativa,
           (select count(*)::int from obras o where o.cliente_id = e.id or o.dono_obra_id = e.id)
             + (select count(*)::int from obra_empresas oe where oe.empresa_id = e.id) as n_obras,
           (select count(*)::int from trabalhadores w where w.empresa_id = e.id and w.ativo) as n_trabalhadores,
           (select count(*)::int from documentos d left join trabalhadores w on w.id = d.trabalhador_id
             where (d.empresa_id = e.id or w.empresa_id = e.id) and d.data_validade < current_date) as docs_expirados,
           (select count(*)::int from documentos d left join trabalhadores w on w.id = d.trabalhador_id
             where (d.empresa_id = e.id or w.empresa_id = e.id) and d.data_validade between current_date and current_date + 30) as docs_a_expirar
      from empresas e
     where ${tipo === "cliente" ? sql`(e.e_cliente or e.e_dono_obra)` : sql`e.e_subempreiteiro`}
       ${f.inativas ? sql`` : sql`and e.ativa`}
       ${t ? sql`and (e.nome ilike ${t} or e.nif ilike ${t} or e.localidade ilike ${t})` : sql``}
     order by e.nome`;
}

export type Empresa = {
  id: string; nome: string; nif: string | null; morada: string | null; codigo_postal: string | null; localidade: string | null;
  email: string | null; telefone: string | null; contacto: string | null; e_cliente: boolean; e_dono_obra: boolean;
  e_subempreiteiro: boolean; alvara: string | null; custo_hora: number | null; ativa: boolean; notas: string | null;
};

export async function obterEmpresa(id: string): Promise<Empresa | null> {
  if (!eUuid(id)) return null;
  const [e] = await sql<Empresa[]>`
    select id, nome, nif, morada, codigo_postal, localidade, email, telefone, contacto, e_cliente, e_dono_obra, e_subempreiteiro,
           alvara, custo_hora, ativa, notas from empresas where id = ${id}`;
  return e ?? null;
}

export type DadosEmpresa = Omit<Empresa, "id">;

export async function criarEmpresa(d: DadosEmpresa, por: string) {
  const [e] = await sql<{ id: string }[]>`insert into empresas ${sql({ ...d, criado_por: por })} returning id`;
  return e.id;
}

export async function atualizarEmpresa(id: string, d: DadosEmpresa) {
  await sql`update empresas set ${sql(d)} where id = ${id}`;
}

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

// ---------- Trabalhadores ----------

export type Trabalhador = {
  id: string; empresa_id: string; nome: string; nif: string | null; categoria: string | null;
  custo_hora: number | null; ativo: boolean; notas: string | null;
};

export const trabalhadoresDaEmpresa = (empresaId: string) => sql<Trabalhador[]>`
  select id, empresa_id, nome, nif, categoria, custo_hora, ativo, notas from trabalhadores where empresa_id = ${empresaId} order by ativo desc, nome`;

export type DadosTrabalhador = Omit<Trabalhador, "id">;

export async function guardarTrabalhadorBD(id: string | null, d: DadosTrabalhador) {
  if (id) await sql`update trabalhadores set ${sql(d)} where id = ${id} and empresa_id = ${d.empresa_id}`;
  else await sql`insert into trabalhadores ${sql(d)}`;
}
