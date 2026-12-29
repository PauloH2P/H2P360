// Menus da app: áreas no topo e submenus no lateral esquerdo.
// O que aparece (nomes, ordem, área, visível) vem da base de dados e edita-se em BACKOFFICE > Menus.
// Aqui fica só o que não pode ser editado: as páginas que existem e a permissão que cada uma exige.
import { MODULOS, pode, podeAlgumDoc, podeTodos, type Acao, type Modulo, type Quem } from "@/lib/permissoes";

type DefPagina = { href: string; nome: string; modulo: Modulo | null; acoes: readonly Acao[]; proprio?: readonly Acao[]; rotuloProprio?: string };

/**
 * Páginas que existem na app. Um item de menu aponta para uma destas, ou para nenhuma ("em breve").
 * modulo: a permissão da página (uma por página; null = Documentos, com permissões por tipo de documento).
 * acoes: as ações que a página usa, as únicas que se mostram em Níveis de Acesso. A primeira é a que abre a página.
 * proprio: ações em que faz sentido "só o próprio".
 */
export const PAGINAS = {
  orcamentos: { href: "/orcamentos", nome: "Orçamentos", modulo: "comercial", acoes: ["ver", "criar", "editar", "aprovar"] },
  propostas: { href: "/propostas", nome: "Propostas Fornecedores", modulo: "propostas", acoes: ["ver", "criar", "editar"] },
  clientes: { href: "/clientes", nome: "Clientes", modulo: "clientes", acoes: ["ver", "criar", "editar"] },
  fornecedores: { href: "/fornecedores", nome: "Fornecedores", modulo: "fornecedores", acoes: ["ver", "criar", "editar"] },
  obras: { href: "/obras", nome: "Obras", modulo: "obras", acoes: ["ver", "criar", "editar"], proprio: ["ver", "editar"], rotuloProprio: "As minhas obras" },
  distribuicao: { href: "/distribuicao", nome: "Funcionários por Obra", modulo: "distribuicao", acoes: ["ver", "editar"], proprio: ["editar"] },
  mapas: { href: "/mapas", nome: "Mapa Comparativo", modulo: "mapas", acoes: ["ver", "criar", "editar", "aprovar", "anular"] },
  "documentos-emitidos": { href: "/documentos-emitidos", nome: "Documentos", modulo: null, acoes: [] },
  requisicoes: { href: "/requisicoes", nome: "Requisições", modulo: null, acoes: [] },
  horas: { href: "/horas", nome: "Registo de Horas", modulo: "horas", acoes: ["ver", "criar", "editar"], proprio: ["ver", "criar", "editar"] },
  "autos-horas": { href: "/autos-horas", nome: "Autos de Subempreiteiros", modulo: "autos_horas", acoes: ["ver", "criar", "editar", "aprovar", "anular"] },
  bobines: { href: "/bobines", nome: "Controlo de Bobines", modulo: "bobines", acoes: ["ver", "criar", "editar"], proprio: ["ver", "criar", "editar"] },
  moradas: { href: "/moradas", nome: "Moradas de Descarga", modulo: "moradas", acoes: ["ver", "criar", "editar"] },
  empresas: { href: "/empresas", nome: "Empresas", modulo: "empresas", acoes: ["ver", "criar", "editar"] },
  colaboradores: { href: "/colaboradores", nome: "Trabalhadores", modulo: "trabalhadores", acoes: ["ver", "gerir"] },
  documentos: { href: "/documentos", nome: "Documentação e Registos", modulo: "qas", acoes: ["ver", "criar", "editar"], proprio: ["ver", "criar", "editar"], rotuloProprio: "Os meus documentos" },
  ferias: { href: "/ferias", nome: "Férias", modulo: "ferias", acoes: ["ver", "criar", "editar"] },
  formacoes: { href: "/formacoes", nome: "Formações", modulo: "formacoes", acoes: ["ver", "criar", "editar"] },
  viaturas: { href: "/viaturas", nome: "Viaturas", modulo: "frota", acoes: ["ver", "criar", "editar"], proprio: ["ver", "editar"], rotuloProprio: "A minha viatura" },
  ferramentas: { href: "/ferramentas", nome: "Ferramentas", modulo: "equipamentos", acoes: ["ver", "criar", "editar"], proprio: ["ver", "editar"], rotuloProprio: "As minhas ferramentas" },
  compras: { href: "/compras", nome: "Compras", modulo: "compras", acoes: ["ver", "gerir"] },
  faturacao: { href: "/faturacao", nome: "Faturação", modulo: "autos", acoes: ["ver", "criar", "editar", "anular"] },
  analise: { href: "/analise", nome: "Análise", modulo: "analise", acoes: ["ver", "gerir"] },
  custos: { href: "/custos", nome: "Custos e margem por obra", modulo: "custos", acoes: ["ver"] },
  artigos: { href: "/artigos", nome: "Artigos", modulo: "artigos", acoes: ["ver", "criar", "editar"] },
  familias: { href: "/familias", nome: "Famílias", modulo: "familias", acoes: ["ver", "editar"] },
  utilizadores: { href: "/utilizadores", nome: "Utilizadores", modulo: "utilizadores", acoes: ["gerir"] },
  "conf-documentos": { href: "/conf-documentos", nome: "Conf. Documentos", modulo: "conf_documentos", acoes: ["gerir"] },
  "emails-padrao": { href: "/emails-padrao", nome: "Emails Padrão", modulo: "emails_padrao", acoes: ["gerir"] },
  series: { href: "/series", nome: "Séries", modulo: "series", acoes: ["gerir"] },
  "tipos-documento": { href: "/tipos-documento", nome: "Tipos de Documentos", modulo: "tipos_documento", acoes: ["gerir"] },
  "unidades-medida": { href: "/unidades-medida", nome: "Unidades de Medida", modulo: "unidades_medida", acoes: ["gerir"] },
  "fatores-horas": { href: "/fatores-horas", nome: "Acréscimo das Horas", modulo: "fatores_horas", acoes: ["gerir"] },
  menus: { href: "/menus", nome: "Menus", modulo: "menus", acoes: ["gerir"] },
  niveis: { href: "/niveis-acesso", nome: "Níveis de Acesso", modulo: "niveis", acoes: ["gerir"] },
  seguranca: { href: "/seguranca", nome: "Segurança", modulo: "seguranca", acoes: ["ver"] },
  configuracoes: { href: "/configuracoes", nome: "Configurações", modulo: "configuracoes", acoes: ["gerir"] },
} as const satisfies Record<string, DefPagina>;
export type Pagina = keyof typeof PAGINAS;
export const defPagina = (p: Pagina): DefPagina => PAGINAS[p];
/** Permissão guardada no item de menu (Documentos não tem módulo: decide-se pelos tipos). */
export const moduloDaPagina = (p: Pagina): string => PAGINAS[p].modulo ?? "documentos";
export const ePagina = (v: unknown): v is Pagina => typeof v === "string" && v in PAGINAS;
export const eModulo = (v: unknown): v is Modulo => typeof v === "string" && (MODULOS as readonly string[]).includes(v);

export type AreaDados = { codigo: string; rotulo: string; titulo: string; ordem: number; visivel: boolean };
/** perfis: quem vê o submenu (null = ainda sem a migração 0010: decide a permissão do módulo). */
export type ItemDados = {
  id: string; area_codigo: string; rotulo: string; pagina: string | null; modulo: string; ordem: number; visivel: boolean;
  perfis?: string[] | null;
};
export type DadosMenu = { areas: AreaDados[]; itens: ItemDados[] };

/** Menus de origem, usados enquanto a base de dados não tem as tabelas de menus (igual à migração 0020). */
export const MENU_PADRAO: DadosMenu = (() => {
  const areas: [string, string, string][] = [
    ["dashboard", "DASHBOARD", "Dashboard"], ["comercial", "COMERCIAL", "Comercial"], ["producao", "PRODUÇÃO", "Produção"],
    ["qas", "QAS", "Qualidade, Ambiente e Segurança"], ["financeiro", "FINANCEIRO", "Financeiro"], ["backoffice", "BACKOFFICE", "Backoffice"],
  ];
  const paginas: [string, Pagina[]][] = [
    ["comercial", ["orcamentos", "propostas"]],
    ["producao", ["clientes", "fornecedores", "obras", "distribuicao", "mapas", "documentos-emitidos", "horas", "autos-horas", "bobines", "moradas"]],
    ["qas", ["empresas", "documentos", "viaturas", "ferramentas", "ferias", "formacoes"]],
    ["financeiro", ["compras", "faturacao", "analise"]],
    ["backoffice", ["artigos", "familias", "utilizadores", "conf-documentos", "emails-padrao", "series", "tipos-documento", "unidades-medida", "fatores-horas", "menus", "niveis", "seguranca", "configuracoes"]],
  ];
  const itens = paginas.flatMap(([area, ps]) => ps.map((p): [string, string, string | null, string] => [area, PAGINAS[p].nome, p, moduloDaPagina(p)]));
  return {
    areas: areas.map(([codigo, rotulo, titulo], i) => ({ codigo, rotulo, titulo, ordem: (i + 1) * 10, visivel: true })),
    itens: itens.map(([area_codigo, rotulo, pagina, modulo], i) => ({ id: `padrao-${i}`, area_codigo, rotulo, pagina, modulo, ordem: i, visivel: true })),
  };
})();

export const AREA_DASHBOARD = "dashboard";

export type ItemMenu = { rotulo: string; href: string | null };
export type AreaMenu = { id: string; titulo: string; rotulo: string; href: string; itens: ItemMenu[] };

const porOrdem = <T extends { ordem: number; rotulo: string }>(a: T, b: T) => a.ordem - b.ordem || a.rotulo.localeCompare(b.rotulo, "pt");

/** Pode ver esta página? */
export function podeVerPagina(q: Quem, p: Pagina): boolean {
  const { modulo, acoes, proprio } = defPagina(p);
  if (!modulo) return podeAlgumDoc(q, "ver");
  return proprio?.includes(acoes[0]) ? pode(q, modulo, acoes[0]) : podeTodos(q, modulo, acoes[0]);
}

/** Menu que esta pessoa vê: itens visíveis dos módulos a que tem acesso; áreas sem itens ficam de fora. */
export function menuPara(q: Quem & { colaborador: { perfil?: string } }, dados: DadosMenu = MENU_PADRAO): AreaMenu[] {
  const res: AreaMenu[] = [];
  for (const a of [...dados.areas].filter((x) => x.visivel).sort(porOrdem)) {
    // O DASHBOARD não tem submenus: abre direto a página de indicadores (todos os que entram podem ver).
    if (a.codigo === AREA_DASHBOARD) {
      res.push({ id: a.codigo, titulo: a.titulo, rotulo: a.rotulo, href: "/dashboard", itens: [] });
      continue;
    }
    const itens: ItemMenu[] = [];
    for (const i of dados.itens.filter((x) => x.area_codigo === a.codigo && x.visivel).sort(porOrdem)) {
      // "Quem vê": perfis escolhidos em Menus. A página continua a exigir a sua permissão.
      const comPerfis = Array.isArray(i.perfis) && q.colaborador.perfil !== undefined;
      if (comPerfis && !i.perfis!.includes(q.colaborador.perfil!)) continue;
      if (i.pagina !== null) {
        if (!ePagina(i.pagina) || !podeVerPagina(q, i.pagina)) continue;
        const def = defPagina(i.pagina);
        // Com âmbito "próprio", uma página de lista mostra só o que é seu: o nome diz isso.
        const rotulo = def.rotuloProprio && def.modulo && !podeTodos(q, def.modulo, "ver") ? def.rotuloProprio : i.rotulo;
        itens.push({ rotulo, href: def.href });
      } else {
        if (!comPerfis && (!eModulo(i.modulo) || !pode(q, i.modulo, "ver"))) continue;
        itens.push({ rotulo: i.rotulo, href: null });
      }
    }
    if (!itens.length) continue;
    res.push({ id: a.codigo, titulo: a.titulo, rotulo: a.rotulo, href: itens.find((i) => i.href)?.href ?? `/modulo/${a.codigo}`, itens });
  }
  return res;
}

/** Área ativa para um caminho: a que tem o item cujo href é prefixo do caminho. */
export function areaAtiva(menu: AreaMenu[], caminho: string): AreaMenu | undefined {
  if (caminho === "/dashboard") return menu.find((a) => a.id === AREA_DASHBOARD);
  const m = caminho.match(/^\/modulo\/([a-z0-9-]+)/);
  if (m) return menu.find((a) => a.id === m[1]);
  return menu.find((a) => a.itens.some((i) => i.href && (caminho === i.href || caminho.startsWith(i.href + "/"))));
}
