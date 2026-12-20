import { describe, expect, it } from "vitest";
import { z } from "zod";
import { dataOpc, emailOpc, euroOpc, kmOpc, lerForm, textoObrig, textoOpc, uuid } from "@/lib/validacao";
import { ibanValido } from "@/lib/validacao";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};

describe("validação no servidor", () => {
  it("custos: não negativos, máximo 2 casas, vírgula decimal", () => {
    expect(euroOpc.parse("12,50")).toBe(12.5);
    expect(euroOpc.parse("")).toBeNull();
    expect(() => euroOpc.parse("-5")).toThrow();
    expect(() => euroOpc.parse("1,234")).toThrow();
    expect(() => euroOpc.parse("abc")).toThrow();
    expect(() => euroOpc.parse("99999999")).toThrow();
  });
  it("km: inteiros, não negativos, com separadores", () => {
    expect(kmOpc.parse("123 456")).toBe(123456);
    expect(kmOpc.parse("123.456")).toBe(123456);
    expect(() => kmOpc.parse("-1")).toThrow();
    expect(() => kmOpc.parse("12,5")).toThrow();
  });
  it("datas, emails, uuid, textos", () => {
    expect(dataOpc.parse("2026-12-19")).toBe("2026-12-19");
    expect(() => dataOpc.parse("19/12/2026")).toThrow();
    expect(() => dataOpc.parse("2026-02-30x")).toThrow();
    expect(emailOpc.parse(" A@B.PT ")).toBe("a@b.pt");
    expect(() => emailOpc.parse("nao-e-email")).toThrow();
    expect(() => uuid.parse("1; drop table x")).toThrow();
    expect(() => textoObrig(5).parse("   ")).toThrow();
    expect(() => textoOpc(3).parse("abcd")).toThrow();
    expect(textoOpc(10).parse("a\u0000b")).toBe("ab");
  });
  it("lerForm devolve a primeira mensagem de erro", () => {
    const r = lerForm(z.object({ nome: textoObrig(10, "O nome é obrigatório.") }), fd({ nome: "" }));
    expect(r).toEqual({ ok: false, erro: "O nome é obrigatório." });
  });

  it("IBAN pelo módulo 97", () => {
    expect(ibanValido("PT50000201231234567890154")).toBe(true);
    expect(ibanValido("PT50000201231234567890155")).toBe(false);
    expect(ibanValido("PT5000020123123456789015")).toBe(false);
    expect(ibanValido("DE89370400440532013000")).toBe(true);
    expect(ibanValido("pt50000201231234567890154")).toBe(false);
  });
});
