import { describe, expect, it } from "vitest";
import { areaAtiva, menuPara } from "@/lib/menu";
import type { Permissoes } from "@/lib/permissoes";

const quem = (permissoes: Permissoes) => ({ colaborador: { id: "x" }, permissoes });

describe("menu", () => {
  it("colaborador só vê as suas ferramentas e viatura, em Produção", () => {
    const m = menuPara(quem({ "equipamentos.ver": "proprio", "frota.ver": "proprio", "utilizadores.ver": "proprio" }));
    expect(m.map((a) => a.id)).toEqual(["producao"]);
    expect(m[0].itens.map((i) => i.rotulo)).toEqual(["As minhas ferramentas", "A minha viatura"]);
  });
  it("área sem páginas prontas aponta para /modulo/<id>", () => {
    const m = menuPara(quem({ "qas.ver": "todos" }));
    expect(m[0]).toMatchObject({ id: "qas", href: "/modulo/qas" });
    expect(m[0].itens.every((i) => i.href === null)).toBe(true);
  });
  it("Utilizadores exige gerir com âmbito todos", () => {
    const m = menuPara(quem({ "utilizadores.ver": "todos" }));
    expect(m[0].itens.map((i) => i.rotulo)).toEqual(["Colaboradores"]);
  });
  it("área ativa pelo caminho", () => {
    const m = menuPara(quem({ "equipamentos.ver": "todos", "utilizadores.ver": "todos", "qas.ver": "todos" }));
    expect(areaAtiva(m, "/ferramentas/abc")?.id).toBe("producao");
    expect(areaAtiva(m, "/colaboradores")?.id).toBe("backoffice");
    expect(areaAtiva(m, "/modulo/qas")?.id).toBe("qas");
    expect(areaAtiva(m, "/conta")).toBeUndefined();
  });
});
