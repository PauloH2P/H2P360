import { describe, expect, it } from "vitest";
import { avisoErroNifPt, converterRespostaNifPt, erroNifPt } from "@/lib/nif";

const exemplo = {
  result: "success",
  records: {
    "509442013": {
      nif: 509442013, title: "Empresa Exemplo, Lda", address: "Rua das Flores, 10", pc4: "4000", pc3: "123", city: "Porto",
      activity: "Construção de edifícios", status: "active", cae: ["41200", "43210"],
      contacts: { email: "geral@exemplo.pt", phone: "912 345 678", website: "exemplo.pt", fax: null },
    },
  },
  nif_validation: true, is_nif: true, credits: { used: "free", left: [] },
};

describe("NIF.PT", () => {
  it("converte a resposta para os campos da app", () => {
    expect(converterRespostaNifPt("509442013", exemplo)).toEqual({
      nif: "509442013", nome: "Empresa Exemplo, Lda", morada: "Rua das Flores, 10", codigo_postal: "4000-123", localidade: "Porto",
      email: "geral@exemplo.pt", telefone: "912 345 678", cae: "41200", atividade: "Construção de edifícios", ativa: true,
    });
  });
  it("devolve null sem registo e marca entidades inativas", () => {
    expect(converterRespostaNifPt("123456789", exemplo)).toBeNull();
    expect(converterRespostaNifPt("509442013", { records: [] })).toBeNull();
    const inativa = { records: { "509442013": { ...exemplo.records["509442013"], status: "inactive", pc3: "" } } };
    const d = converterRespostaNifPt("509442013", inativa)!;
    expect(d.ativa).toBe(false);
    expect(d.codigo_postal).toBeNull();
  });
  it("lê a mensagem de erro", () => {
    expect(erroNifPt({ result: "error", message: "No credits" })).toBe("No credits");
    expect(erroNifPt(exemplo)).toBeNull();
  });
  it("distingue chave inválida e limite atingido de um NIF sem dados", () => {
    expect(avisoErroNifPt({ result: "error", message: "Key not valid" })).toMatch(/chave do NIF\.PT não é válida/);
    expect(avisoErroNifPt({ result: "error", message: "Limit per minute reached" })).toMatch(/limite de pesquisas/);
    expect(avisoErroNifPt({ result: "error", message: "No records found" })).toBeNull();
    expect(avisoErroNifPt(exemplo)).toBeNull();
  });
});
