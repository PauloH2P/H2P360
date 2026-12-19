// Estrutura dos menus: 5 áreas no topo, submenus no lateral esquerdo.
// Um item sem href ainda não existe: aparece como "em breve" a quem tem acesso ao módulo.
import { pode, podeTodos, type Acao, type Modulo, type Quem } from "@/lib/permissoes";

/** soTodos: a página lista dados de toda a gente, por isso exige essa ação com âmbito "todos". */
type ItemDef = { rotulo: string; rotuloProprio?: string; modulo: Modulo; href?: string; soTodos?: Acao };
type AreaDef = { id: string; titulo: string; rotulo: string; itens: ItemDef[] };

export const AREAS: AreaDef[] = [
  { id: "comercial", titulo: "Comercial", rotulo: "COMERCIAL", itens: [
    { rotulo: "Pedidos de orçamento", modulo: "comercial" },
    { rotulo: "Propostas", modulo: "comercial" },
    { rotulo: "Clientes e donos de obra", modulo: "comercial" },
    { rotulo: "Mapas comparativos", modulo: "mapas" },
  ] },
  { id: "producao", titulo: "Produção", rotulo: "PRODUÇÃO", itens: [
    { rotulo: "Obras", modulo: "obras" },
    { rotulo: "Requisições", modulo: "requisicoes" },
    { rotulo: "Encomendas", modulo: "encomendas" },
    { rotulo: "Autos de medição", modulo: "autos" },
  ] },
  { id: "qas", titulo: "Qualidade, Ambiente e Segurança", rotulo: "QAS", itens: [
    { rotulo: "Ferramentas", rotuloProprio: "As minhas ferramentas", modulo: "equipamentos", href: "/ferramentas" },
    { rotulo: "Viaturas", rotuloProprio: "A minha viatura", modulo: "frota", href: "/viaturas" },
    { rotulo: "Documentos e registos", modulo: "qas" },
    { rotulo: "Não conformidades", modulo: "qas" },
    { rotulo: "Formações", modulo: "qas" },
    { rotulo: "EPI", modulo: "qas" },
    { rotulo: "Auditorias", modulo: "qas" },
  ] },
  { id: "financeiro", titulo: "Financeiro", rotulo: "FINANCEIRO", itens: [
    { rotulo: "Custos e margem por obra", modulo: "custos" },
    { rotulo: "Faturação", modulo: "autos" },
  ] },
  { id: "backoffice", titulo: "Backoffice", rotulo: "BACKOFFICE", itens: [
    { rotulo: "Colaboradores", modulo: "utilizadores", href: "/colaboradores", soTodos: "ver" },
    { rotulo: "Utilizadores", modulo: "utilizadores", href: "/utilizadores", soTodos: "gerir" },
    { rotulo: "Segurança", modulo: "seguranca", href: "/seguranca", soTodos: "ver" },
  ] },
];

export type ItemMenu = { rotulo: string; href: string | null };
export type AreaMenu = { id: string; titulo: string; rotulo: string; href: string; itens: ItemMenu[] };

/** Menu que esta pessoa vê: só itens dos módulos a que tem acesso; áreas vazias ficam de fora. */
export function menuPara(q: Quem): AreaMenu[] {
  const res: AreaMenu[] = [];
  for (const a of AREAS) {
    const itens: ItemMenu[] = [];
    for (const i of a.itens) {
      if (!pode(q, i.modulo, "ver")) continue;
      if (i.soTodos && !podeTodos(q, i.modulo, i.soTodos)) continue;
      const rotulo = i.rotuloProprio && !podeTodos(q, i.modulo, "ver") ? i.rotuloProprio : i.rotulo;
      itens.push({ rotulo, href: i.href ?? null });
    }
    if (!itens.length) continue;
    res.push({ id: a.id, titulo: a.titulo, rotulo: a.rotulo, href: itens.find((i) => i.href)?.href ?? `/modulo/${a.id}`, itens });
  }
  return res;
}

/** Área ativa para um caminho: a que tem o item cujo href é prefixo do caminho. */
export function areaAtiva(menu: AreaMenu[], caminho: string): AreaMenu | undefined {
  const m = caminho.match(/^\/modulo\/([a-z]+)/);
  if (m) return menu.find((a) => a.id === m[1]);
  return menu.find((a) => a.itens.some((i) => i.href && (caminho === i.href || caminho.startsWith(i.href + "/"))));
}
