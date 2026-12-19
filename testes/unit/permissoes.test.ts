import { describe, expect, it } from "vitest";
import { montarPermissoes, pode, podeTodos, type Quem } from "@/lib/permissoes";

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

  it("ignora módulos, ações e âmbitos desconhecidos", () => {
    const q = quem([
      { modulo: "inventado", acao: "ver", ambito: "todos" },
      { modulo: "frota", acao: "apagar_tudo", ambito: "todos" },
      { modulo: "frota", acao: "ver", ambito: "obras" },
    ]);
    expect(q.permissoes).toEqual({});
  });
});
