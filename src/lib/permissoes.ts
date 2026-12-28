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

export const MODULOS = [
  "obras", "comercial", "mapas", "requisicoes", "encomendas", "autos", "custos",
  "horas", "autos_horas", "bobines", "empresas", "equipamentos", "frota", "qas", "utilizadores", "seguranca",
] as const;
export type Modulo = (typeof MODULOS)[number];
export const NOMES_MODULO: Record<Modulo, string> = {
  obras: "Obras", comercial: "Comercial", mapas: "Mapas comparativos", requisicoes: "Requisições", encomendas: "Documentos e encomendas",
  autos: "Autos de medição", custos: "Custos e margem", horas: "Registo de horas", autos_horas: "Autos de subempreiteiros", bobines: "Controlo de bobines", empresas: "Clientes e subempreiteiros", equipamentos: "Ferramentas e máquinas", frota: "Frota automóvel", qas: "QAS",
  utilizadores: "Colaboradores e utilizadores", seguranca: "Registo de segurança",
};

export const ACOES = ["ver", "criar", "editar", "aprovar", "anular", "exportar", "gerir"] as const;
export type Acao = (typeof ACOES)[number];
export const NOMES_ACAO: Record<Acao, string> = {
  ver: "Ver", criar: "Criar", editar: "Editar", aprovar: "Aprovar", anular: "Anular", exportar: "Exportar", gerir: "Gerir",
};

/** proprio = só registos criados por si ou atribuídos a si · todos = todos os registos. */
export type Ambito = "proprio" | "todos";
export type Permissoes = Partial<Record<`${Modulo}.${Acao}`, Ambito>>;

/** Quem está a pedir: basta o id e as permissões do perfil (a sessão serve). */
export type Quem = { colaborador: { id: string }; permissoes: Permissoes };

/** Converte as linhas da tabela permissoes no mapa usado pela app. Ignora valores desconhecidos. */
export function montarPermissoes(linhas: readonly { modulo: string; acao: string; ambito: string }[]): Permissoes {
  const p: Permissoes = {};
  for (const l of linhas) {
    if ((MODULOS as readonly string[]).includes(l.modulo) && (ACOES as readonly string[]).includes(l.acao)
        && (l.ambito === "proprio" || l.ambito === "todos")) {
      p[`${l.modulo as Modulo}.${l.acao as Acao}`] = l.ambito;
    }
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
  const a = ambito(q, modulo, acao);
  if (!a) return false;
  if (a === "todos" || dono === undefined) return true;
  return dono !== null && dono === q.colaborador.id;
}
