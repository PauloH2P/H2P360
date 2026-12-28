import { describe, expect, it } from "vitest";
import { montarPermissoes, permissoesAdmin, pode, podeAlgumDoc, podeTipoDoc, podeTodos, tiposDocCom, type Quem } from "@/lib/permissoes";

const eu = "11111111-1111-1111-1111-111111111111";
const outro = "22222222-2222-2222-2222-222222222222";
const quem = (linhas: { modulo: string; acao: string; ambito: string }[]): Quem => ({
  colaborador: { id: eu }, permissoes: montarPermissoes(linhas),
});

describe("permissões", () => {
  const encarregado = quem([
    { modulo: "equipamentos", acao: "ver", ambito: "todos" },
    { modulo: "equipamentos", acao: "editar", ambito: "proprio" },
    { modulo: "frota", acao: "ver", ambito: "proprio" },
  ]);

  it("âmbito todos aceita qualquer registo", () => {
    expect(pode(encarregado, "equipamentos", "ver", outro)).toBe(true);
    expect(pode(encarregado, "equipamentos", "ver", null)).toBe(true);
    expect(podeTodos(encarregado, "equipamentos", "ver")).toBe(true);
  });

  it("âmbito próprio só aceita registos seus", () => {
    expect(pode(encarregado, "equipamentos", "editar", eu)).toBe(true);
    expect(pode(encarregado, "equipamentos", "editar", outro)).toBe(false);
    expect(pode(encarregado, "equipamentos", "editar", null)).toBe(false); // armazém = de ninguém
    expect(podeTodos(encarregado, "equipamentos", "editar")).toBe(false);
  });

  it("sem dono diz só se tem a ação", () => {
    expect(pode(encarregado, "frota", "ver")).toBe(true);
    expect(pode(encarregado, "frota", "editar")).toBe(false);
    expect(pode(encarregado, "utilizadores", "gerir")).toBe(false);
  });

  it("documentos: cada tipo tem as suas permissões", () => {
    const [req, enc] = ["33333333-3333-3333-3333-333333333333", "44444444-4444-4444-4444-444444444444"];
    const q = quem([{ modulo: `doc:${req}`, acao: "ver", ambito: "proprio" }, { modulo: `doc:${req}`, acao: "criar", ambito: "todos" }, { modulo: `doc:${enc}`, acao: "ver", ambito: "todos" }]);
    expect(podeTipoDoc(q, req, "ver", eu)).toBe(true);
    expect(podeTipoDoc(q, req, "ver", outro)).toBe(false);
    expect(podeTipoDoc(q, enc, "ver", outro)).toBe(true);
    expect(podeTipoDoc(q, enc, "criar")).toBe(false);
    expect(tiposDocCom(q, "ver")).toEqual([req, enc]);
    expect(podeAlgumDoc(q, "exportar")).toBe(false);
    expect(podeTipoDoc({ ...q, permissoes: permissoesAdmin([enc]) }, enc, "anular", outro)).toBe(true);
  });

  it("ignora módulos, ações e âmbitos desconhecidos", () => {
    const q = quem([
      { modulo: "inventado", acao: "ver", ambito: "todos" },
      { modulo: "frota", acao: "apagar_tudo", ambito: "todos" },
      { modulo: "frota", acao: "ver", ambito: "obras" },
    ]);
    expect(q.permissoes).toEqual({});
  });
});
