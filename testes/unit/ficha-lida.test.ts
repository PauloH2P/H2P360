import { describe, expect, it } from "vitest";
import { compararFicha, normalizarLido } from "@/lib/ficha-lida";

describe("dados lidos para a ficha", () => {
  it("valida cada campo", () => {
    expect(normalizarLido("nif", "PT 123 456 789")).toBe("123456789");
    expect(normalizarLido("nif", "123456780")).toBeNull();
    expect(normalizarLido("data_nascimento", "12-03-1990")).toBeNull();
    expect(normalizarLido("codigo_postal", "4000 - 123")).toBe("4000-123");
    expect(normalizarLido("iban", "PT50 0002 0123 1234 5678 9015 5")).toBeNull();
    expect(normalizarLido("nacionalidade", " Portuguesa\n")).toBe("Portuguesa");
  });
  it("só o que é diferente; escolhe o que falta e a identificação renovada", () => {
    const r = compararFicha(
      [{ campo: "nif", valor: "123456789" }, { campo: "nacionalidade", valor: "portuguesa" }, { campo: "morada", valor: "Rua B" }, { campo: "niss", valor: "12345678901" },
        { campo: "cc_numero", valor: "1 ZZ2" }, { campo: "cc_validade", valor: "2031-01-01" }, { campo: "perfil", valor: "ADMIN" }, { campo: "constructor", valor: "x" }],
      { nif: "123456789", nacionalidade: "Portuguesa", morada: "Rua A", niss: null, cc_numero: "1 ZZ1", cc_validade: "2026-01-01" });
    expect(r.map((x) => [x.campo, x.sugerido])).toEqual([["morada", false], ["niss", true], ["cc_numero", true], ["cc_validade", true]]);
  });
});
