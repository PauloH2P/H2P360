// Níveis de acesso: perfis, módulos, ações e âmbitos.
// A matriz (que perfil pode o quê) está na base de dados (tabelas perfis e permissoes, migração 0007).
// Aqui fica só o vocabulário válido e a regra de decisão, usada em todas as páginas e ações do servidor.

export const PERFIS = {
  ADMIN: "ADMIN",
  PRODUCAO: "Produção",
  COMERCIAL: "Comercial",
  QAS: "QAS",
  ENCARREGADO: "Encarregado",
  COLABORADOR: "Colaborador",
} as const;
export type Perfil = keyof typeof PERFIS;
export const CODIGOS_PERFIL = Object.keys(PERFIS) as [Perfil, ...Perfil[]];
export const ePerfil = (v: unknown): v is Perfil => typeof v === "string" && v in PERFIS;

/** Um módulo por página (as páginas e as ações que cada uma usa estão em menu.ts). Os documentos têm permissões por tipo: ver TipoDoc abaixo. */
export const MODULOS = [
  "comercial", "propostas", "clientes", "fornecedores", "obras", "distribuicao", "mapas", "horas", "autos_horas", "bobines", "moradas",
  "empresas", "trabalhadores", "qas", "ferias", "formacoes", "frota", "equipamentos", "compras", "autos", "analise", "custos",
  "artigos", "familias", "utilizadores", "conf_documentos", "emails_padrao", "series", "tipos_documento", "unidades_medida",
  "fatores_horas", "menus", "niveis", "seguranca", "configuracoes",
] as const;
export type Modulo = (typeof MODULOS)[number];

export const ACOES = ["ver", "criar", "editar", "aprovar", "anular", "exportar", "gerir"] as const;
export type Acao = (typeof ACOES)[number];
export const NOMES_ACAO: Record<Acao, string> = {
  ver: "Ver", criar: "Criar", editar: "Editar", aprovar: "Aprovar", anular: "Anular", exportar: "Exportar", gerir: "Gerir",
};

/** proprio = só registos criados por si ou atribuídos a si · todos = todos os registos. */
export type Ambito = "proprio" | "todos";
/** Chaves: "modulo.acao" e, nos documentos, "doc:<id do tipo>.acao" (só tipos ativos para o perfil). */
export type Permissoes = Partial<Record<`${Modulo}.${Acao}` | `doc:${string}.${Acao}`, Ambito>>;

/** Quem está a pedir: basta o id e as permissões do perfil (a sessão serve). */
export type Quem = { colaborador: { id: string }; permissoes: Permissoes };

/** Converte as linhas da tabela permissoes no mapa usado pela app. Ignora valores desconhecidos. */
export function montarPermissoes(linhas: readonly { modulo: string; acao: string; ambito: string }[]): Permissoes {
  const p: Permissoes = {};
  for (const l of linhas) {
    if (((MODULOS as readonly string[]).includes(l.modulo) || /^doc:[0-9a-f-]{36}$/.test(l.modulo)) && (ACOES as readonly string[]).includes(l.acao)
        && (l.ambito === "proprio" || l.ambito === "todos")) {
      p[`${l.modulo as Modulo}.${l.acao as Acao}`] = l.ambito;
    }
  }
  return p;
}

/** O ADMIN pode tudo, em todas as páginas e em todos os tipos de documento. */
export function permissoesAdmin(tiposDoc: readonly string[]): Permissoes {
  const p: Permissoes = {};
  for (const a of ACOES) {
    for (const m of MODULOS) p[`${m}.${a}`] = "todos";
    for (const t of tiposDoc) p[`doc:${t}.${a}`] = "todos";
  }
  return p;
}

/** Âmbito que a pessoa tem para esta ação, ou null se não tem acesso. */
export const ambito = (q: Quem, modulo: Modulo, acao: Acao): Ambito | null => q.permissoes[`${modulo}.${acao}`] ?? null;

/** Pode fazer a ação em todos os registos do módulo? */
export const podeTodos = (q: Quem, modulo: Modulo, acao: Acao) => ambito(q, modulo, acao) === "todos";

/**
 * Pode fazer a ação?
 * - Sem `dono`: tem a ação com algum âmbito (serve para menus e listas).
 * - Com `dono` (id do colaborador a quem o registo pertence ou está atribuído; null = de ninguém):
 *   âmbito "todos", ou âmbito "proprio" e o registo é seu.
 */
export function pode(q: Quem, modulo: Modulo, acao: Acao, dono?: string | null): boolean {
  return cabe(q, ambito(q, modulo, acao), dono);
}

const cabe = (q: Quem, a: Ambito | null, dono?: string | null) =>
  a === "todos" || (a === "proprio" && (dono === undefined || (dono !== null && dono === q.colaborador.id)));

// ---------- Documentos: permissões por tipo (tabela permissoes_documentos) ----------

export const ACOES_DOC = ["ver", "criar", "editar", "anular", "exportar"] as const satisfies readonly Acao[];

export const ambitoTipoDoc = (q: Quem, tipoId: string, acao: Acao): Ambito | null => q.permissoes[`doc:${tipoId}.${acao}`] ?? null;

/** Pode fazer a ação neste tipo de documento? `dono` como em pode(). */
export const podeTipoDoc = (q: Quem, tipoId: string, acao: Acao, dono?: string | null) => cabe(q, ambitoTipoDoc(q, tipoId, acao), dono);

/** Tipos de documento em que a pessoa tem a ação, com qualquer âmbito. */
export const tiposDocCom = (q: Quem, acao: Acao): string[] =>
  Object.keys(q.permissoes).filter((k) => k.startsWith("doc:") && k.endsWith(`.${acao}`)).map((k) => k.slice(4, -acao.length - 1));

/** Tem a ação em algum tipo de documento? */
export const podeAlgumDoc = (q: Quem, acao: Acao) => tiposDocCom(q, acao).length > 0;
