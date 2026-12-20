// Menus da app: áreas no topo e submenus no lateral esquerdo.
// O que aparece (nomes, ordem, área, visível) vem da base de dados e edita-se em BACKOFFICE > Menus.
// Aqui fica só o que não pode ser editado: as páginas que existem e a permissão que cada uma exige.
import { MODULOS, pode, podeTodos, type Acao, type Modulo, type Quem } from "@/lib/permissoes";

/** Páginas que existem na app. Um item de menu aponta para uma destas, ou para nenhuma ("em breve"). */
export const PAGINAS = {
  obras: { href: "/obras", nome: "Obras", modulo: "obras", rotuloProprio: "As minhas obras" },
  horas: { href: "/horas", nome: "Registo de horas", modulo: "horas" },
  clientes: { href: "/clientes", nome: "Clientes e donos de obra", modulo: "empresas", soTodos: "ver" },
  subempreiteiros: { href: "/subempreiteiros", nome: "Subempreiteiros", modulo: "empresas", soTodos: "ver" },
  documentos: { href: "/documentos", nome: "Documentos e registos", modulo: "qas", rotuloProprio: "Os meus documentos" },
  "fatores-horas": { href: "/fatores-horas", nome: "Acréscimos das horas", modulo: "custos", soTodos: "gerir" },
  ferramentas: { href: "/ferramentas", nome: "Ferramentas", modulo: "equipamentos", rotuloProprio: "As minhas ferramentas" },
  viaturas: { href: "/viaturas", nome: "Viaturas", modulo: "frota", rotuloProprio: "A minha viatura" },
  colaboradores: { href: "/colaboradores", nome: "Trabalhadores", modulo: "utilizadores", soTodos: "ver" },
  "tipos-documento": { href: "/tipos-documento", nome: "Tipos de documento", modulo: "qas", soTodos: "gerir" },
  utilizadores: { href: "/utilizadores", nome: "Utilizadores", modulo: "utilizadores", soTodos: "gerir" },
  seguranca: { href: "/seguranca", nome: "Segurança", modulo: "seguranca", soTodos: "ver" },
  niveis: { href: "/niveis-acesso", nome: "Níveis de acesso", modulo: "utilizadores", soTodos: "gerir" },
  menus: { href: "/menus", nome: "Menus", modulo: "utilizadores", soTodos: "gerir" },
  "documentos-emitidos": { href: "/documentos-emitidos", nome: "Documentos", modulo: "encomendas", rotuloProprio: "Os meus documentos" },
  requisicoes: { href: "/requisicoes", nome: "Requisições", modulo: "requisicoes", rotuloProprio: "As minhas requisições" },
  "conf-documentos": { href: "/conf-documentos", nome: "Conf. Documentos", modulo: "encomendas", soTodos: "gerir" },
  series: { href: "/series", nome: "Séries", modulo: "encomendas", soTodos: "gerir" },
  fornecedores: { href: "/fornecedores", nome: "Fornecedores", modulo: "encomendas", soTodos: "ver" },
  artigos: { href: "/artigos", nome: "Artigos", modulo: "encomendas", soTodos: "ver" },
  familias: { href: "/familias", nome: "Famílias", modulo: "encomendas", soTodos: "ver" },
  moradas: { href: "/moradas", nome: "Moradas de descarga", modulo: "encomendas", soTodos: "ver" },
  "unidades-medida": { href: "/unidades-medida", nome: "Unidades de medida", modulo: "encomendas", soTodos: "editar" },
  configuracoes: { href: "/configuracoes", nome: "Configurações", modulo: "utilizadores", soTodos: "gerir" },
  custos: { href: "/custos", nome: "Custos e margem por obra", modulo: "custos", soTodos: "ver" },
} as const satisfies Record<string, { href: string; nome: string; modulo: Modulo; rotuloProprio?: string; soTodos?: Acao }>;
export type Pagina = keyof typeof PAGINAS;
export const ePagina = (v: unknown): v is Pagina => typeof v === "string" && v in PAGINAS;
export const eModulo = (v: unknown): v is Modulo => typeof v === "string" && (MODULOS as readonly string[]).includes(v);

export type AreaDados = { codigo: string; rotulo: string; titulo: string; ordem: number; visivel: boolean };
/** perfis: quem vê o submenu (null = ainda sem a migração 0010: decide a permissão do módulo). */
export type ItemDados = {
  id: string; area_codigo: string; rotulo: string; pagina: string | null; modulo: string; ordem: number; visivel: boolean;
  perfis?: string[] | null;
};
export type DadosMenu = { areas: AreaDados[]; itens: ItemDados[] };

/** Menus de origem, usados enquanto a base de dados não tem as tabelas de menus (igual à migração 0008). */
export const MENU_PADRAO: DadosMenu = (() => {
  const areas: [string, string, string][] = [
    ["dashboard", "DASHBOARD", "Dashboard"], ["comercial", "COMERCIAL", "Comercial"], ["producao", "PRODUÇÃO", "Produção"],
    ["qas", "QAS", "Qualidade, Ambiente e Segurança"], ["financeiro", "FINANCEIRO", "Financeiro"], ["backoffice", "BACKOFFICE", "Backoffice"],
  ];
  const itens: [string, string, string | null, string][] = [
    ["comercial", "Pedidos de orçamento", null, "comercial"], ["comercial", "Propostas", null, "comercial"],
    ["comercial", "Clientes e donos de obra", "clientes", "empresas"], ["comercial", "Mapas comparativos", null, "mapas"],
    ["producao", "Obras", "obras", "obras"], ["producao", "Registo de horas", "horas", "horas"],
    ["producao", "Requisições", "requisicoes", "requisicoes"],
    ["producao", "Documentos", "documentos-emitidos", "encomendas"],
    ["producao", "Fornecedores", "fornecedores", "encomendas"], ["producao", "Artigos", "artigos", "encomendas"],
    ["producao", "Famílias", "familias", "encomendas"], ["producao", "Moradas de descarga", "moradas", "encomendas"],
    ["producao", "Autos de medição", null, "autos"],
    ["producao", "Subempreiteiros", "subempreiteiros", "empresas"],
    ["qas", "Ferramentas", "ferramentas", "equipamentos"], ["qas", "Viaturas", "viaturas", "frota"],
    ["qas", "Documentos e registos", "documentos", "qas"], ["qas", "Não conformidades", null, "qas"], ["qas", "Formações", null, "qas"],
    ["qas", "EPI", null, "qas"], ["qas", "Auditorias", null, "qas"],
    ["financeiro", "Custos e margem por obra", "custos", "custos"], ["financeiro", "Faturação", null, "autos"],
    ["backoffice", "Trabalhadores", "colaboradores", "utilizadores"], ["backoffice", "Utilizadores", "utilizadores", "utilizadores"],
    ["backoffice", "Segurança", "seguranca", "seguranca"], ["backoffice", "Acréscimos das horas", "fatores-horas", "custos"],
    ["backoffice", "Níveis de acesso", "niveis", "utilizadores"], ["backoffice", "Menus", "menus", "utilizadores"],
    ["backoffice", "Tipos de documento", "tipos-documento", "qas"],
    ["backoffice", "Conf. Documentos", "conf-documentos", "encomendas"], ["backoffice", "Séries", "series", "encomendas"],
    ["backoffice", "Unidades de medida", "unidades-medida", "encomendas"], ["backoffice", "Configurações", "configuracoes", "utilizadores"],
  ];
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
  const def = PAGINAS[p] as { modulo: Modulo; soTodos?: Acao };
  if (!pode(q, def.modulo, "ver")) return false;
  return !def.soTodos || podeTodos(q, def.modulo, def.soTodos);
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
        const def = PAGINAS[i.pagina] as { href: string; modulo: Modulo; rotuloProprio?: string };
        // Com âmbito "próprio", uma página de lista mostra só o que é seu: o nome diz isso.
        const rotulo = def.rotuloProprio && !podeTodos(q, def.modulo, "ver") ? def.rotuloProprio : i.rotulo;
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
