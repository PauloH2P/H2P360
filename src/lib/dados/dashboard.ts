import "server-only";
import { podeTodos, type Quem } from "@/lib/permissoes";
import { sql } from "@/lib/db";
import { alertasViatura } from "@/lib/frota";
import type { Indicador } from "@/lib/indicadores";
import { listarViaturas } from "./viaturas";
import { resumoSeguranca } from "./contas";
import { contarValidades } from "./documentos";

const semTabela = (e: unknown) => (e as { code?: string }).code === "42P01";
/** Sem a migração 0012 o indicador fica sem valor em vez de partir o dashboard. */
const semTabelaOk = (e: unknown) => { if (!semTabela(e)) throw e; };

/** Indicadores escolhidos pela pessoa, ou null se nunca escolheu (ou a migração 0009 não está aplicada). */
export async function lerEscolha(colaboradorId: string): Promise<string[] | null> {
  try {
    const [r] = await sql<{ indicadores: string[] }[]>`select indicadores from dashboard_preferencias where colaborador_id = ${colaboradorId}`;
    return r ? r.indicadores : null;
  } catch (e) {
    if (semTabela(e)) return null;
    throw e;
  }
}

export async function guardarEscolhaBD(colaboradorId: string, indicadores: Indicador[]) {
  await sql`insert into dashboard_preferencias (colaborador_id, indicadores, atualizado_em) values (${colaboradorId}, ${indicadores}, now())
            on conflict (colaborador_id) do update set indicadores = excluded.indicadores, atualizado_em = now()`;
}

export type Valor = { valor: number; nota?: string; tom?: "aviso" | "alerta" };

/** Calcula só os indicadores pedidos, com o âmbito da pessoa (todos ou só os seus). */
export async function calcularIndicadores(q: Quem, lista: Indicador[]): Promise<Partial<Record<Indicador, Valor>>> {
  const quer = (...i: Indicador[]) => i.some((x) => lista.includes(x));
  const eu = q.colaborador.id;
  const out: Partial<Record<Indicador, Valor>> = {};
  const tarefas: Promise<void>[] = [];

  if (quer("ferramentas", "ferramentas_armazem")) tarefas.push((async () => {
    const todas = podeTodos(q, "equipamentos", "ver");
    const [r] = await sql<{ total: number; armazem: number }[]>`
      select count(*)::int as total, count(*) filter (where colaborador_id is null)::int as armazem
        from ferramentas ${todas ? sql`` : sql`where colaborador_id = ${eu}`}`;
    out.ferramentas = { valor: r.total, nota: todas ? undefined : "consigo" };
    if (todas) out.ferramentas_armazem = { valor: r.armazem };
  })());

  if (quer("viaturas", "viaturas_alertas", "viaturas_urgentes")) tarefas.push((async () => {
    const todas = podeTodos(q, "frota", "ver");
    const v = (await listarViaturas(todas ? { estado: "ativa" } : { colaboradorId: eu })).filter((x) => x.estado === "ativa");
    const al = v.map((x) => alertasViatura(x));
    const comAlerta = al.filter((a) => a.length).length;
    const urgentes = al.filter((a) => a.some((x) => x.nivel === "urgente")).length;
    out.viaturas = { valor: v.length, nota: todas ? undefined : "consigo" };
    out.viaturas_alertas = { valor: comAlerta, tom: comAlerta ? "aviso" : undefined };
    out.viaturas_urgentes = { valor: urgentes, tom: urgentes ? "alerta" : undefined };
  })());

  if (quer("obras_em_curso")) tarefas.push((async () => {
    const todas = podeTodos(q, "obras", "ver");
    const [r] = await sql<{ n: number }[]>`select count(*)::int as n from obras where estado = 'em_curso'
      ${todas ? sql`` : sql`and (diretor_obra_id = ${eu} or encarregado_id = ${eu})`}`;
    out.obras_em_curso = { valor: r.n, nota: todas ? undefined : "suas" };
  })().catch(semTabelaOk));

  if (quer("documentos_expirados", "documentos_a_expirar")) tarefas.push((async () => {
    const todos = podeTodos(q, "qas", "ver");
    const r = await contarValidades(todos ? undefined : eu);
    out.documentos_expirados = { valor: r.expirados, tom: r.expirados ? "alerta" : undefined, nota: todos ? undefined : "seus" };
    out.documentos_a_expirar = { valor: r.a_expirar, tom: r.a_expirar ? "aviso" : undefined, nota: todos ? undefined : "seus" };
  })().catch(semTabelaOk));

  if (quer("horas_mes")) tarefas.push((async () => {
    const todas = podeTodos(q, "horas", "ver");
    const [r] = await sql<{ h: number }[]>`
      select coalesce(sum(h_normal + h_extra + h_noturna + h_sab + h_sab_extra + h_sab_noturna + h_dom + h_dom_extra + h_dom_noturna), 0)::float8 as h
        from registos_horas where data >= date_trunc('month', current_date)
        ${todas ? sql`` : sql`and (criado_por = ${eu} or colaborador_id = ${eu})`}`;
    out.horas_mes = { valor: Math.round(r.h), nota: todas ? undefined : "suas" };
  })().catch(semTabelaOk));

  if (quer("colaboradores")) tarefas.push((async () => {
    const [r] = await sql<{ n: number }[]>`select count(*)::int as n from colaboradores where ativo`;
    out.colaboradores = { valor: r.n };
  })());

  if (quer("falhas_login", "sessoes")) tarefas.push((async () => {
    const r = await resumoSeguranca();
    out.falhas_login = { valor: r.falhas_24h, tom: r.falhas_24h >= 10 ? "alerta" : r.falhas_24h ? "aviso" : undefined };
    out.sessoes = { valor: r.sessoes_ativas };
  })());

  await Promise.all(tarefas);
  return out;
}
