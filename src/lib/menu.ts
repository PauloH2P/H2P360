// Menus da app: áreas no topo e submenus no lateral esquerdo.
// O que aparece (nomes, ordem, área, visível) vem da base de dados e edita-se em BACKOFFICE > Menus.
// Aqui fica só o que não pode ser editado: as páginas que existem e a permissão que cada uma exige.
import { MODULOS, pode, podeTodos, type Acao, type Modulo, type Quem } from "@/lib/permissoes";

/** Páginas que existem na app. Um item de menu aponta para uma destas, ou para nenhuma ("em breve"). */
export const PAGINAS = {
  orcamentos: { href: "/orcamentos", nome: "Orçamentos", modulo: "comercial", soTodos: "ver" },
  propostas: { href: "/propostas", nome: "Propostas Fornecedores", modulo: "comercial", soTodos: "ver" },
  clientes: { href: "/clientes", nome: "Clientes", modulo: "empresas", soTodos: "ver" },
  fornecedores: { href: "/fornecedores", nome: "Fornecedores", modulo: "encomendas", soTodos: "ver" },
  obras: { href: "/obras", nome: "Obras", modulo: "obras", rotuloProprio: "As minhas obras" },
  distribuicao: { href: "/distribuicao", nome: "Funcionários por Obra", modulo: "obras", soTodos: "ver" },
  mapas: { href: "/mapas", nome: "Mapa Comparativo", modulo: "mapas", soTodos: "ver" },
  // Quem só tem Requisições também entra em Documentos: vê e cria as suas requisições.
  "documentos-emitidos": { href: "/documentos-emitidos", nome: "Documentos", modulo: "encomendas", tambem: "requisicoes" },
  requisicoes: { href: "/requisicoes", nome: "Requisições", modulo: "requisicoes", rotuloProprio: "As minhas requisições" },
  horas: { href: "/horas", nome: "Registo de Horas", modulo: "horas" },
  bobines: { href: "/bobines", nome: "Controlo de Bobines", modulo: "bobines" },
  moradas: { href: "/moradas", nome: "Moradas de Descarga", modulo: "encomendas", soTodos: "ver" },
  empresas: { href: "/empresas", nome: "Empresas", modulo: "empresas", soTodos: "ver" },
  colaboradores: { href: "/colaboradores", nome: "Trabalhadores", modulo: "utilizadores", soTodos: "ver" },
  documentos: { href: "/documentos", nome: "Documentação e Registos", modulo: "qas", rotuloProprio: "Os meus documentos" },
  ferias: { href: "/ferias", nome: "Férias", modulo: "qas", soTodos: "ver" },
  formacoes: { href: "/formacoes", nome: "Formações", modulo: "qas", soTodos: "ver" },
  viaturas: { href: "/viaturas", nome: "Viaturas", modulo: "frota", rotuloProprio: "A minha viatura" },
  ferramentas: { href: "/ferramentas", nome: "Ferramentas", modulo: "equipamentos", rotuloProprio: "As minhas ferramentas" },
  compras: { href: "/compras", nome: "Compras", modulo: "mapas", soTodos: "ver" },
  faturacao: { href: "/faturacao", nome: "Faturação", modulo: "autos", soTodos: "ver" },
  analise: { href: "/analise", nome: "Análise", modulo: "custos", soTodos: "ver" },
  custos: { href: "/custos", nome: "Custos e margem por obra", modulo: "custos", soTodos: "ver" },
  artigos: { href: "/artigos", nome: "Artigos", modulo: "encomendas", soTodos: "ver" },
  familias: { href: "/familias", nome: "Famílias", modulo: "encomendas", soTodos: "ver" },
  utilizadores: { href: "/utilizadores", nome: "Utilizadores", modulo: "utilizadores", soTodos: "gerir" },
  "conf-documentos": { href: "/conf-documentos", nome: "Conf. Documentos", modulo: "encomendas", soTodos: "gerir" },
  "emails-padrao": { href: "/emails-padrao", nome: "Emails Padrão", modulo: "encomendas", soTodos: "gerir" },
  series: { href: "/series", nome: "Séries", modulo: "encomendas", soTodos: "gerir" },
  "tipos-documento": { href: "/tipos-documento", nome: "Tipos de Documentos", modulo: "qas", soTodos: "gerir" },
  "unidades-medida": { href: "/unidades-medida", nome: "Unidades de Medida", modulo: "encomendas", soTodos: "editar" },
  "fatores-horas": { href: "/fatores-horas", nome: "Acréscimo das Horas", modulo: "custos", soTodos: "gerir" },
  menus: { href: "/menus", nome: "Menus", modulo: "utilizadores", soTodos: "gerir" },
  niveis: { href: "/niveis-acesso", nome: "Níveis de Acesso", modulo: "utilizadores", soTodos: "gerir" },
  seguranca: { href: "/seguranca", nome: "Segurança", modulo: "seguranca", soTodos: "ver" },
  configuracoes: { href: "/configuracoes", nome: "Configurações", modulo: "utilizadores", soTodos: "gerir" },
} as const satisfies Record<string, { href: string; nome: string; modulo: Modulo; rotuloProprio?: string; soTodos?: Acao; tambem?: Modulo }>;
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

/** Menus de origem, usados enquanto a base de dados não tem as tabelas de menus (igual à migração 0020). */
export const MENU_PADRAO: DadosMenu = (() => {
  const areas: [string, string, string][] = [
    ["dashboard", "DASHBOARD", "Dashboard"], ["comercial", "COMERCIAL", "Comercial"], ["producao", "PRODUÇÃO", "Produção"],
    ["qas", "QAS", "Qualidade, Ambiente e Segurança"], ["financeiro", "FINANCEIRO", "Financeiro"], ["backoffice", "BACKOFFICE", "Backoffice"],
  ];
  const paginas: [string, Pagina[]][] = [
    ["comercial", ["orcamentos", "propostas"]],
    ["producao", ["clientes", "fornecedores", "obras", "distribuicao", "mapas", "documentos-emitidos", "horas", "bobines", "moradas"]],
    ["qas", ["empresas", "documentos", "viaturas", "ferramentas", "ferias", "formacoes"]],
    ["financeiro", ["compras", "faturacao", "analise"]],
    ["backoffice", ["artigos", "familias", "utilizadores", "conf-documentos", "emails-padrao", "series", "tipos-documento", "unidades-medida", "fatores-horas", "menus", "niveis", "seguranca", "configuracoes"]],
  ];
  const itens = paginas.flatMap(([area, ps]) => ps.map((p): [string, string, string | null, string] => [area, PAGINAS[p].nome, p, PAGINAS[p].modulo]));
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
  const def = PAGINAS[p] as { modulo: Modulo; soTodos?: Acao; tambem?: Modulo };
  if (def.tambem && pode(q, def.tambem, "ver")) return true;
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
