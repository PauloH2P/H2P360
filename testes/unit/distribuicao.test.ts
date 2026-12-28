import { describe, expect, it } from "vitest";
import { alocacoesDoCartao, diasALargar, nomeCurto, numeroSemana, segundaDe, semanasDesde } from "@/lib/distribuicao";

describe("distribuição por obra", () => {
  it("número da semana, também na passagem do ano", () => {
    expect(numeroSemana("2026-12-27")).toBe(52);
    expect(numeroSemana("2026-12-28")).toBe(53);
    expect(numeroSemana("2027-01-03")).toBe(53);
    expect(numeroSemana("2027-01-04")).toBe(1);
    expect(numeroSemana("2025-12-29")).toBe(1);
  });
  it("semanas de segunda a sexta, ou com o fim de semana", () => {
    expect(segundaDe("2027-01-03")).toBe("2026-12-28");
    const s = semanasDesde("2026-12-28", 2, false);
    expect(s.map((x) => [x.numero, x.dias.length])).toEqual([[53, 5], [1, 5]]);
    expect(semanasDesde("2026-12-28", 1, true)[0].dias.at(-1)).toBe("2027-01-03");
  });
  it("largar ocupa a semana ou só o dia; ao fim de semana é sempre só o dia", () => {
    expect(diasALargar("2027-01-06", true)).toEqual(["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"]);
    expect(diasALargar("2027-01-06", false)).toEqual(["2027-01-06"]);
    expect(diasALargar("2027-01-09", true)).toEqual(["2027-01-09"]);
  });
  it("arrastar um cartão leva os dias da mesma pessoa, obra e semana", () => {
    const a = (id: string, data: string, obra_id = "o", colaborador_id: string | null = "c", empresa_id: string | null = null) => ({ id, data, obra_id, colaborador_id, empresa_id });
    const l = [a("1", "2027-01-04"), a("2", "2027-01-06"), a("3", "2027-01-11"), a("4", "2027-01-04", "x"), a("5", "2027-01-05", "o", "y"), a("6", "2027-01-09"), a("7", "2027-01-04", "o", null, "e"), a("8", "2027-01-05", "o", null, "e")];
    expect(alocacoesDoCartao(l, l[0], true).map((x) => x.id)).toEqual(["1", "2"]);
    expect(alocacoesDoCartao(l, l[0], false).map((x) => x.id)).toEqual(["1"]);
    expect(alocacoesDoCartao(l, l[5], true).map((x) => x.id)).toEqual(["6"]);
    expect(alocacoesDoCartao(l, l[6], true).map((x) => x.id)).toEqual(["7", "8"]);
  });
  it("nome curto", () => {
    expect(nomeCurto("  Lucas de Castro  Metzner ")).toBe("Lucas Metzner");
    expect(nomeCurto("André Pinto")).toBe("André Pinto");
  });
});
