import { describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { hashPassword, precisaRehash, problemaPassword, verificarPassword } from "@/lib/seguranca/password";
import { gerarToken, hashToken, tokenValido } from "@/lib/seguranca/tokens";

describe("hash de passwords", () => {
  it("scrypt: verifica a certa, recusa a errada, sal diferente em cada hash", async () => {
    const h1 = await hashPassword("uma frase bem comprida");
    const h2 = await hashPassword("uma frase bem comprida");
    expect(h1).toMatch(/^scrypt\$17\$8\$1\$/);
    expect(h1).not.toEqual(h2);
    expect(h1).not.toContain("uma frase");
    expect(await verificarPassword("uma frase bem comprida", h1)).toBe(true);
    expect(await verificarPassword("uma frase bem compridA", h1)).toBe(false);
    expect(precisaRehash(h1)).toBe(false);
  });
  it("aceita hashes bcrypt antigos do Supabase e pede rehash", async () => {
    const antigo = bcrypt.hashSync("Password-antiga-1", 10);
    expect(await verificarPassword("Password-antiga-1", antigo)).toBe(true);
    expect(await verificarPassword("errada", antigo)).toBe(false);
    expect(precisaRehash(antigo)).toBe(true);
  });
  it("recusa hashes em formato desconhecido", async () => {
    expect(await verificarPassword("x", "md5$abc")).toBe(false);
    expect(await verificarPassword("x", "")).toBe(false);
  });
});

describe("regras de password", () => {
  it("mínimo, máximo, comuns e email", () => {
    expect(problemaPassword("curta")).toMatch(/pelo menos/);
    expect(problemaPassword("a".repeat(129))).toMatch(/mais de/);
    expect(problemaPassword("1234567890")).toMatch(/comum/);
    expect(problemaPassword("zzzzzzzzzzzz")).toMatch(/comum/);
    expect(problemaPassword("paulo.ferreira2026", "paulo.ferreira@h2p.pt")).toMatch(/email/);
    expect(problemaPassword("cavalo bateria agrafo")).toBeNull();
  });
});

describe("tokens", () => {
  it("256 bits, formato fixo, hash não reversível", () => {
    const t = gerarToken();
    expect(tokenValido(t)).toBe(true);
    expect(tokenValido(t + "x")).toBe(false);
    expect(tokenValido("' or 1=1 --")).toBe(false);
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(Array.from({ length: 1000 }, gerarToken)).size).toBe(1000);
  });
});
