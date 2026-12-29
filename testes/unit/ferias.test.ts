import { describe, expect, it } from "vitest";
import { anoValido, diasUteis, feriados, noAno, pascoa, posicao } from "@/lib/ferias";

describe("férias", () => {
  it("Páscoa e feriados móveis", () => {
    expect([2024, 2025, 2026, 2027].map(pascoa)).toEqual(["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28"]);
    expect(feriados(2026).get("2026-04-03")).toBe("Sexta-feira Santa");
    expect(feriados(2026).get("2026-06-04")).toBe("Corpo de Deus");
  });
  it("dias úteis sem fins de semana nem feriados, também a passar de ano", () => {
    expect(diasUteis("2026-08-03", "2026-08-21")).toBe(15); // 15/8 é sábado
    expect(diasUteis("2026-12-07", "2026-12-11")).toBe(4); // 8/12
    expect(diasUteis("2026-12-28", "2027-01-04")).toBe(5); // 1/1
    expect(diasUteis("2026-08-15", "2026-08-16")).toBe(0);
  });
  it("corta o período ao ano e posiciona-o", () => {
    const p = { data_inicio: "2026-12-28", data_fim: "2027-01-04" };
    expect(noAno(p, 2027)).toEqual({ inicio: "2027-01-01", fim: "2027-01-04" });
    expect(noAno(p, 2025)).toBeNull();
    expect(posicao("2026-01-01", "2026-12-31", 2026)).toEqual({ esquerda: 0, largura: 100 });
  });
  it("ano do endereço", () => { expect(anoValido("2027", 2026)).toBe(2027); expect(anoValido("1900", 2026)).toBe(2026); expect(anoValido(["x"], 2026)).toBe(2026); });
});
