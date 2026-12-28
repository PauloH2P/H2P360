import { describe, expect, it } from "vitest";
import { FATORES_PADRAO, camposDoDia, custoHoras, diasDoMes, diaSemana, estadoDocumento, horasSeparadas, mesValido, nifValido, semanasDoMes, totalHoras } from "@/lib/obras";
import { menuPara } from "@/lib/menu";
import type { Permissoes } from "@/lib/permissoes";

describe("obras, documentos e horas", () => {
  it("valida o NIF pelo dígito de controlo", () => {
    expect(nifValido("501964843")).toBe(true);
    expect(nifValido("501964844")).toBe(false);
    expect(nifValido("12345678")).toBe(false);
  });
  it("estado da validade: expirado, a expirar (dentro do aviso), em dia, sem validade", () => {
    const hoje = new Date("2026-12-20T10:00:00Z");
    expect(estadoDocumento("2025-01-26", hoje)).toBe("expirado");
    expect(estadoDocumento("2026-12-20", hoje)).toBe("a_expirar");
    expect(estadoDocumento("2027-01-19", hoje)).toBe("a_expirar");
    expect(estadoDocumento("2027-01-31", hoje)).toBe("ok");
    expect(estadoDocumento(null, hoje)).toBe("sem_validade");
  });
  it("horas em separado: normais + extra + noturnas, sem zeros no fim", () => {
    expect(horasSeparadas([{ h_normal: 8, h_extra: 2, h_noturna: 1 }])).toBe("8 + 2 + 1");
    expect(horasSeparadas([{ h_normal: 4 }, { h_normal: 4, h_noturna: 1.5 }])).toBe("8 + 0 + 1,5");
    expect(horasSeparadas([{ h_sab: 5, h_sab_extra: 1 }])).toBe("5 + 1");
    expect(horasSeparadas([{ h_normal: 8 }])).toBe("8");
  });
  it("soma as 9 colunas de horas e calcula o custo", () => {
    const h = { h_normal: 8, h_extra: 1.5, h_sab: 0 };
    expect(totalHoras(h)).toBe(9.5);
    expect(custoHoras(h, 12.5, { ...FATORES_PADRAO, h_extra: 1 })).toBe(118.75);
    // acréscimos de origem: extra 1,38×, fim de semana 1,5×
    expect(custoHoras(h, 12.5)).toBe(125.88);
    expect(custoHoras({ h_sab: 4 }, 10)).toBe(60);
    expect(custoHoras(h, null)).toBeNull();
  });
  it("mês: só AAAA-MM dentro de ± 2 anos", () => {
    const hoje = new Date("2026-12-20T10:00:00Z");
    expect(mesValido("2026-11", hoje)).toBe("2026-11");
    expect(mesValido("2100-01", hoje)).toBe("2026-12");
    expect(mesValido("x", hoje)).toBe("2026-12");
    expect(diasDoMes("2026-02")).toHaveLength(28);
    expect(diaSemana("2026-12-20")).toBe(0);
  });
  it("encarregado vê As minhas obras e Registo de horas em PRODUÇÃO", () => {
    const p: Permissoes = { "obras.ver": "proprio", "horas.ver": "proprio", "horas.criar": "proprio" };
    const m = menuPara({ colaborador: { id: "x" }, permissoes: p }).find((a) => a.id === "producao");
    expect(m?.itens.filter((i) => i.href).map((i) => i.rotulo)).toEqual(["As minhas obras", "Registo de Horas"]);
  });
  it("clientes e empresas exigem empresas.ver a todos", () => {
    const m = menuPara({ colaborador: { id: "x" }, permissoes: { "empresas.ver": "todos" } });
    expect(m.flatMap((a) => a.itens.map((i) => i.href))).toEqual(["/clientes", "/empresas"]);
  });

  it("calendário: semanas de segunda a domingo e campos do dia", () => {
    const s = semanasDoMes("2026-12");  // 1 de dezembro de 2026 é terça
    expect(s[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(s.every((w) => w.length === 7)).toBe(true);
    expect(s.flat().filter(Boolean)).toHaveLength(31);
    expect(camposDoDia("2026-12-21")).toEqual(["h_normal", "h_extra", "h_noturna"]);
    expect(camposDoDia("2026-12-19")).toEqual(["h_sab", "h_sab_extra", "h_sab_noturna"]);
    expect(camposDoDia("2026-12-20")).toEqual(["h_dom", "h_dom_extra", "h_dom_noturna"]);
  });
});
