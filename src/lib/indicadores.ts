// Catálogo dos indicadores do DASHBOARD. Cada pessoa escolhe quais quer ver; só aparecem os que o seu perfil permite.
import { pode, podeTodos, type Quem } from "@/lib/permissoes";

export const INDICADORES = {
  ferramentas: { titulo: "Ferramentas", descricao: "Total de ferramentas e máquinas (ou as suas)", href: "/ferramentas" },
  ferramentas_armazem: { titulo: "Ferramentas em armazém", descricao: "Sem colaborador atribuído", href: "/ferramentas?com=armazem" },
  viaturas: { titulo: "Viaturas ativas", descricao: "Viaturas ativas da frota (ou a sua)", href: "/viaturas" },
  viaturas_alertas: { titulo: "Viaturas com alertas", descricao: "Revisão, IPO, seguro ou IUC a chegar", href: "/viaturas?alertas=1" },
  viaturas_urgentes: { titulo: "Alertas urgentes da frota", descricao: "Revisão passada, IPO ou seguro em atraso ou a 7 dias", href: "/viaturas?alertas=1" },
  obras_em_curso: { titulo: "Obras em curso", descricao: "Obras em curso (ou as suas)", href: "/obras" },
  documentos_expirados: { titulo: "Documentos expirados", descricao: "Documentos de obras, empresas e pessoas fora de validade", href: "/documentos?estado=expirado" },
  documentos_a_expirar: { titulo: "Documentos a expirar", descricao: "Expiram nos próximos 30 dias", href: "/documentos?estado=a_expirar" },
  horas_mes: { titulo: "Horas este mês", descricao: "Horas registadas no mês atual (ou as suas)", href: "/horas" },
  colaboradores: { titulo: "Colaboradores ativos", descricao: "Pessoas ativas na plataforma", href: "/colaboradores" },
  falhas_login: { titulo: "Entradas falhadas (24 h)", descricao: "Tentativas de entrada com password errada", href: "/seguranca" },
  sessoes: { titulo: "Sessões ativas", descricao: "Pessoas com sessão aberta", href: "/seguranca" },
} as const;

export type Indicador = keyof typeof INDICADORES;
export const eIndicador = (v: unknown): v is Indicador => typeof v === "string" && v in INDICADORES;

/** Indicadores que o perfil permite ver. */
export function indicadoresPermitidos(q: Quem): Indicador[] {
  const ok: Record<Indicador, boolean> = {
    ferramentas: pode(q, "equipamentos", "ver"),
    ferramentas_armazem: podeTodos(q, "equipamentos", "ver"),
    viaturas: pode(q, "frota", "ver"),
    viaturas_alertas: pode(q, "frota", "ver"),
    viaturas_urgentes: pode(q, "frota", "ver"),
    obras_em_curso: pode(q, "obras", "ver"),
    documentos_expirados: pode(q, "qas", "ver"),
    documentos_a_expirar: pode(q, "qas", "ver"),
    horas_mes: pode(q, "horas", "ver"),
    colaboradores: podeTodos(q, "trabalhadores", "ver"),
    falhas_login: podeTodos(q, "seguranca", "ver"),
    sessoes: podeTodos(q, "seguranca", "ver"),
  };
  return (Object.keys(INDICADORES) as Indicador[]).filter((i) => ok[i]);
}

export const PADRAO: Indicador[] = ["ferramentas", "viaturas", "viaturas_alertas", "viaturas_urgentes"];

/** Os escolhidos (pela ordem do catálogo) que o perfil permite; sem escolha guardada, os por omissão. */
export function indicadoresAMostrar(q: Quem, escolhidos: string[] | null): Indicador[] {
  const perm = indicadoresPermitidos(q);
  const base = escolhidos ?? PADRAO;
  return perm.filter((i) => base.includes(i));
}
