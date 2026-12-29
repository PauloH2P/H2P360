import "server-only";
import type { TransactionSql } from "postgres";
import { pode, type Quem } from "@/lib/permissoes";
import { sql } from "@/lib/db";
import { ErroApp } from "./erros";
import { eUuid } from "./colaboradores";

export type ViaturaLista = {
  id: string; matricula: string; marca: string | null; modelo: string | null; km_atual: number | null;
  km_proxima_revisao: number | null; data_proxima_ipo: string | null; data_seguro: string | null; mes_iuc: number | null;
  estado: string; localizacao: string | null; atribuida_em: string | null; colaborador: { id: string; nome: string } | null;
};

type ComColab<T> = Omit<T, "colaborador"> & { c_id: string | null; c_nome: string | null };
const colab = <T,>({ c_id, c_nome, ...r }: ComColab<T>) => ({ ...r, colaborador: c_id ? { id: c_id, nome: c_nome! } : null }) as T;

/** Matrículas para sugerir nas guias de transporte. */
export const listaMatriculas = async () => (await sql<{ matricula: string }[]>`select matricula from viaturas order by matricula`).map((v) => v.matricula);

export async function listarViaturas(f: { colaboradorId?: string; estado?: string }) {
  const r = await sql<ComColab<ViaturaLista>[]>`
    select v.id, v.matricula, v.marca, v.modelo, v.km_atual, v.km_proxima_revisao, v.data_proxima_ipo, v.data_seguro,
           v.mes_iuc, v.estado, v.localizacao, v.atribuida_em, c.id as c_id, c.nome as c_nome
      from viaturas v left join colaboradores c on c.id = v.colaborador_id
     where true
       ${f.colaboradorId ? sql`and v.colaborador_id = ${f.colaboradorId}` : sql``}
       ${f.estado ? sql`and v.estado = ${f.estado}` : sql``}
     order by v.matricula`;
  return r.map((x) => colab<ViaturaLista>(x));
}

export type Viatura = ViaturaLista & {
  data_matricula: string | null; data_aquisicao: string | null; km_aquisicao: number | null; notas: string | null;
};

export async function obterViatura(id: string): Promise<Viatura | null> {
  if (!eUuid(id)) return null;
  const [v] = await sql<ComColab<Viatura>[]>`
    select v.id, v.matricula, v.marca, v.modelo, v.data_matricula, v.mes_iuc, v.data_aquisicao, v.km_aquisicao, v.km_atual,
           v.km_proxima_revisao, v.data_proxima_ipo, v.data_seguro, v.estado, v.localizacao, v.atribuida_em, v.notas,
           c.id as c_id, c.nome as c_nome
      from viaturas v left join colaboradores c on c.id = v.colaborador_id where v.id = ${id}`;
  return v ? colab<Viatura>(v) : null;
}

export async function eventosViatura(id: string, comKm: boolean) {
  const r = await sql<{ id: string; tipo: string; data: string; km: number | null; custo: number | null; descricao: string | null; autor: string | null }[]>`
    select e.id, e.tipo, e.data, e.km, e.custo, e.descricao, a.nome as autor
      from eventos_viatura e left join colaboradores a on a.id = e.criado_por
     where e.viatura_id = ${id} ${comKm ? sql`` : sql`and e.tipo <> 'km'`}
     order by e.data desc, e.id desc limit ${comKm ? 500 : 100}`;
  return r.map((e) => ({ ...e, autor: e.autor ? { nome: e.autor } : null }));
}

export async function movimentosViatura(id: string) {
  const r = await sql<{ id: string; data: string; para_texto: string | null; km: number | null; notas: string | null; autor: string | null }[]>`
    select m.id, m.data, m.para_texto, m.km, m.notas, a.nome as autor
      from movimentos_viatura m left join colaboradores a on a.id = m.criado_por
     where m.viatura_id = ${id} order by m.data desc, m.id desc limit 30`;
  return r.map((m) => ({ ...m, autor: m.autor ? { nome: m.autor } : null }));
}

export const ultimoKm = async (id: string) =>
  (await sql<{ data: string; km: number }[]>`select data, km from eventos_viatura where viatura_id = ${id} and tipo = 'km' order by data desc limit 1`)[0] ?? null;

export const viaturasDoColaborador = (id: string) =>
  sql<{ id: string; matricula: string; marca: string | null; modelo: string | null }[]>`select id, matricula, marca, modelo from viaturas where colaborador_id = ${id}`;

type Tx = TransactionSql;

/** Permissão frota.editar: em todas, ou na viatura atribuída a si. Bloqueia a linha até ao fim da transação. */
async function exigirGestao(tx: Tx, eu: Quem, viaturaId: string, msg: string) {
  const [v] = await tx<{ colaborador_id: string | null }[]>`select colaborador_id from viaturas where id = ${viaturaId} for update`;
  if (!v) throw new ErroApp("Viatura não encontrada.");
  if (!pode(eu, "frota", "editar", v.colaborador_id)) throw new ErroApp(msg);
  return v;
}

export const podeVerViatura = (eu: Quem, v: { colaborador: { id: string } | null }) =>
  pode(eu, "frota", "ver", v.colaborador?.id ?? null);

export async function registarEventoBD(
  eu: Quem,
  e: { viaturaId: string; tipo: string; data: string | null; km: number | null; custo: number | null; descricao: string | null },
) {
  await sql.begin(async (tx) => {
    await exigirGestao(tx, eu, e.viaturaId, "Só pode registar eventos na viatura que tem consigo.");
    await tx`insert into eventos_viatura (viatura_id, tipo, data, km, custo, descricao, criado_por)
             values (${e.viaturaId}, ${e.tipo}, coalesce(${e.data}::date, current_date), ${e.km}, ${e.custo}, ${e.descricao}, ${eu.colaborador.id})`;
    if (e.km != null) await tx`update viaturas set km_atual = ${e.km} where id = ${e.viaturaId} and (km_atual is null or km_atual < ${e.km})`;
  });
}

export async function trocarViaturaBD(
  eu: Quem,
  t: { viaturaId: string; para: string | null; local: string | null; km: number | null; notas: string | null },
) {
  await sql.begin(async (tx) => {
    const v = await exigirGestao(tx, eu, t.viaturaId, "Só pode passar a viatura que tem consigo.");
    if (!t.para && !t.local) throw new ErroApp("Indique o colaborador ou o local.");
    let nome: string | null = null;
    if (t.para) {
      const [c] = await tx<{ nome: string }[]>`select nome from colaboradores where id = ${t.para} and ativo`;
      if (!c) throw new ErroApp("Colaborador de destino inválido.");
      nome = c.nome;
    }
    await tx`update viaturas set colaborador_id = ${t.para}, localizacao = ${t.para ? null : t.local}, atribuida_em = now(),
             km_atual = greatest(coalesce(km_atual, 0), coalesce(${t.km}::int, 0)) where id = ${t.viaturaId}`;
    await tx`insert into movimentos_viatura (viatura_id, de_colaborador_id, para_colaborador_id, para_texto, km, notas, criado_por)
             values (${t.viaturaId}, ${v.colaborador_id}, ${t.para}, ${nome ?? t.local}, ${t.km}, ${t.notas}, ${eu.colaborador.id})`;
    if (t.km != null) {
      await tx`insert into eventos_viatura (viatura_id, tipo, km, descricao, criado_por) values (${t.viaturaId}, 'km', ${t.km}, 'Km na troca de viatura', ${eu.colaborador.id})`;
    }
  });
}

export type DadosViatura = {
  matricula: string; marca: string | null; modelo: string | null; data_matricula: string | null; mes_iuc: number | null;
  data_aquisicao: string | null; km_aquisicao: number | null; km_atual: number | null; km_proxima_revisao: number | null;
  data_proxima_ipo: string | null; data_seguro: string | null; estado: string; notas: string | null;
};

export async function atualizarViatura(id: string, d: DadosViatura) {
  await sql`update viaturas set ${sql(d)} where id = ${id}`;
}

export async function criarViatura(d: DadosViatura) {
  const [v] = await sql<{ id: string }[]>`insert into viaturas ${sql({ ...d, localizacao: "Escritório" })} returning id`;
  return v.id;
}
