import { describe, expect, it } from "vitest";
import { PADRAO, indicadoresAMostrar, indicadoresPermitidos } from "@/lib/indicadores";
import type { Permissoes } from "@/lib/permissoes";

const quem = (permissoes: Permissoes) => ({ colaborador: { id: "x" }, permissoes });

describe("indicadores", () => {
  it("colaborador só tem os indicadores das suas ferramentas e viatura", () => {
    expect(indicadoresPermitidos(quem({ "equipamentos.ver": "proprio", "frota.ver": "proprio" })))
      .toEqual(["ferramentas", "viaturas", "viaturas_alertas", "viaturas_urgentes"]);
  });
  it("sem escolha guardada mostra os por omissão que o perfil permite", () => {
    expect(indicadoresAMostrar(quem({ "frota.ver": "todos" }), null)).toEqual(PADRAO.filter((i) => i.startsWith("viaturas")));
  });
  it("respeita a escolha, pela ordem do catálogo, e ignora o que o perfil não permite", () => {
    const q = quem({ "equipamentos.ver": "todos", "seguranca.ver": "todos" });
    expect(indicadoresAMostrar(q, ["sessoes", "ferramentas_armazem", "viaturas", "xpto"])).toEqual(["ferramentas_armazem", "sessoes"]);
    expect(indicadoresAMostrar(q, [])).toEqual([]);
  });
});
