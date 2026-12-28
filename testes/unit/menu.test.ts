import { describe, expect, it } from "vitest";
import { MENU_PADRAO, PAGINAS, areaAtiva, defPagina, menuPara, type DadosMenu, type Pagina } from "@/lib/menu";
import { MODULOS, type Permissoes } from "@/lib/permissoes";

const quem = (permissoes: Permissoes) => ({ colaborador: { id: "x" }, permissoes });

// O DASHBOARD aparece a todos; os testes das outras áreas ignoram-no.
const menu = (...a: Parameters<typeof menuPara>) => menuPara(...a).filter((x) => x.id !== "dashboard");

describe("menu", () => {
  it("colaborador só vê as suas ferramentas e viatura, em QAS", () => {
    const m = menu(quem({ "equipamentos.ver": "proprio", "frota.ver": "proprio", "utilizadores.ver": "proprio" }));
    expect(m.map((a) => a.id)).toEqual(["qas"]);
    expect(m[0].itens.map((i) => i.rotulo)).toEqual(["A minha viatura", "As minhas ferramentas"]);
  });
  it("área sem páginas prontas aponta para /modulo/<id>", () => {
    const d: DadosMenu = {
      areas: [{ codigo: "comercial", rotulo: "COMERCIAL", titulo: "Comercial", ordem: 1, visivel: true }],
      itens: [{ id: "1", area_codigo: "comercial", rotulo: "Follow-up", pagina: null, modulo: "comercial", ordem: 1, visivel: true }],
    };
    const m = menu(quem({ "comercial.ver": "todos" }), d);
    expect(m[0]).toMatchObject({ id: "comercial", href: "/modulo/comercial" });
    expect(m[0].itens.every((i) => i.href === null)).toBe(true);
  });
  it("páginas de configuração abrem com gerir, cada uma com a sua permissão", () => {
    expect(menu(quem({ "utilizadores.ver": "todos" }))).toEqual([]);
    expect(menu(quem({ "utilizadores.gerir": "todos" }))[0].itens.map((i) => i.rotulo)).toEqual(["Utilizadores"]);
    expect(menu(quem({ "menus.gerir": "todos", "niveis.gerir": "todos" }))[0].itens.map((i) => i.rotulo)).toEqual(["Menus", "Níveis de Acesso"]);
  });
  it("cada módulo pertence a uma só página, e «próprio» só existe em ações que a página usa", () => {
    const defs = (Object.keys(PAGINAS) as Pagina[]).map(defPagina);
    expect(defs.flatMap((d) => d.modulo ?? []).sort()).toEqual([...MODULOS].sort());
    for (const d of defs) for (const a of d.proprio ?? []) expect(d.acoes).toContain(a);
  });
  it("uma página sem suporte para «próprio» não abre com esse âmbito", () => {
    expect(menu(quem({ "artigos.ver": "proprio", "fornecedores.ver": "todos" })).flatMap((a) => a.itens.map((i) => i.rotulo))).toEqual(["Fornecedores"]);
  });
  it("respeita nomes, ordem, área e visível vindos da base de dados", () => {
    const d: DadosMenu = {
      areas: [{ codigo: "frota", rotulo: "FROTA", titulo: "Frota", ordem: 5, visivel: true }, ...MENU_PADRAO.areas],
      itens: [
        { id: "1", area_codigo: "frota", rotulo: "Carros", pagina: "viaturas", modulo: "frota", ordem: 2, visivel: true },
        { id: "2", area_codigo: "frota", rotulo: "Escondido", pagina: "ferramentas", modulo: "equipamentos", ordem: 1, visivel: false },
        { id: "3", area_codigo: "frota", rotulo: "Combustível", pagina: null, modulo: "frota", ordem: 1, visivel: true },
      ],
    };
    const m = menu(quem({ "frota.ver": "todos", "equipamentos.ver": "todos" }), d);
    expect(m.map((a) => a.id)).toEqual(["frota"]);
    expect(m[0].itens).toEqual([{ rotulo: "Combustível", href: null }, { rotulo: "Carros", href: "/viaturas" }]);
    expect(m[0].href).toBe("/viaturas");
  });
  it("área ativa pelo caminho", () => {
    const m = menu(quem({ "equipamentos.ver": "todos", "utilizadores.ver": "todos", "utilizadores.gerir": "todos", "qas.ver": "todos" }));
    expect(areaAtiva(m, "/ferramentas/abc")?.id).toBe("qas");
    expect(areaAtiva(m, "/utilizadores")?.id).toBe("backoffice");
    expect(areaAtiva(m, "/modulo/qas")?.id).toBe("qas");
    expect(areaAtiva(m, "/conta")).toBeUndefined();
  });
  it("quem só tem um tipo de documento vê Documentos, sem mais nada das compras", () => {
    const m = menu(quem({ "doc:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.ver": "proprio" }));
    expect(m.flatMap((a) => a.itens)).toEqual([{ rotulo: "Documentos", href: "/documentos-emitidos" }]);
  });
  it("DASHBOARD aparece a todos, sem submenus, e abre /dashboard", () => {
    const m = menuPara(quem({}));
    expect(m).toEqual([{ id: "dashboard", titulo: "Dashboard", rotulo: "DASHBOARD", href: "/dashboard", itens: [] }]);
    expect(areaAtiva(m, "/dashboard")?.id).toBe("dashboard");
  });
  it("Quem vê: com perfis guardados, só esses perfis veem o submenu (a página continua a exigir permissão)", () => {
    const d: DadosMenu = {
      areas: [{ codigo: "qas", rotulo: "QAS", titulo: "QAS", ordem: 1, visivel: true }],
      itens: [
        { id: "1", area_codigo: "qas", rotulo: "EPI", pagina: null, modulo: "qas", ordem: 1, visivel: true, perfis: ["COLABORADOR"] },
        { id: "2", area_codigo: "qas", rotulo: "Auditorias", pagina: null, modulo: "qas", ordem: 2, visivel: true, perfis: ["ADMIN"] },
        { id: "3", area_codigo: "qas", rotulo: "Viaturas", pagina: "viaturas", modulo: "frota", ordem: 3, visivel: true, perfis: ["COLABORADOR"] },
      ],
    };
    const colab = (p: Permissoes) => ({ colaborador: { id: "x", perfil: "COLABORADOR" }, permissoes: p });
    expect(menuPara(colab({}), d)[0].itens.map((i) => i.rotulo)).toEqual(["EPI"]);
    expect(menuPara(colab({ "frota.ver": "proprio" }), d)[0].itens.map((i) => i.rotulo)).toEqual(["EPI", "A minha viatura"]);
  });
});
