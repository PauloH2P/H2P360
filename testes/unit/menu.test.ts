import { describe, expect, it } from "vitest";
import { MENU_PADRAO, areaAtiva, menuPara, type DadosMenu } from "@/lib/menu";
import type { Permissoes } from "@/lib/permissoes";

const quem = (permissoes: Permissoes) => ({ colaborador: { id: "x" }, permissoes });

describe("menu", () => {
  it("colaborador só vê as suas ferramentas e viatura, em QAS", () => {
    const m = menuPara(quem({ "equipamentos.ver": "proprio", "frota.ver": "proprio", "utilizadores.ver": "proprio" }));
    expect(m.map((a) => a.id)).toEqual(["qas"]);
    expect(m[0].itens.map((i) => i.rotulo)).toEqual(["As minhas ferramentas", "A minha viatura"]);
  });
  it("área sem páginas prontas aponta para /modulo/<id>", () => {
    const m = menuPara(quem({ "qas.ver": "todos" }));
    expect(m[0]).toMatchObject({ id: "qas", href: "/modulo/qas" });
    expect(m[0].itens.every((i) => i.href === null)).toBe(true);
  });
  it("Utilizadores e Menus exigem gerir com âmbito todos", () => {
    const m = menuPara(quem({ "utilizadores.ver": "todos" }));
    expect(m[0].itens.map((i) => i.rotulo)).toEqual(["Colaboradores"]);
    const admin = menuPara(quem({ "utilizadores.ver": "todos", "utilizadores.gerir": "todos" }));
    expect(admin[0].itens.map((i) => i.rotulo)).toEqual(["Colaboradores", "Utilizadores", "Menus"]);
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
    const m = menuPara(quem({ "frota.ver": "todos", "equipamentos.ver": "todos" }), d);
    expect(m.map((a) => a.id)).toEqual(["frota"]);
    expect(m[0].itens).toEqual([{ rotulo: "Combustível", href: null }, { rotulo: "Carros", href: "/viaturas" }]);
    expect(m[0].href).toBe("/viaturas");
  });
  it("área ativa pelo caminho", () => {
    const m = menuPara(quem({ "equipamentos.ver": "todos", "utilizadores.ver": "todos", "qas.ver": "todos" }));
    expect(areaAtiva(m, "/ferramentas/abc")?.id).toBe("qas");
    expect(areaAtiva(m, "/colaboradores")?.id).toBe("backoffice");
    expect(areaAtiva(m, "/modulo/qas")?.id).toBe("qas");
    expect(areaAtiva(m, "/conta")).toBeUndefined();
  });
});
