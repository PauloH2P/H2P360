import { describe, expect, it } from "vitest";
import { NATUREZAS } from "@/lib/documentos";
import { MODELOS, empresaImpressao, marcaDe, modeloDe } from "@/lib/impressao";

describe("modelos de impressão", () => {
  it("há um modelo por tipo de documento", () => expect(Object.keys(MODELOS).sort()).toEqual(Object.keys(NATUREZAS).sort()));
  it("preços só onde devem sair", () => {
    expect(modeloDe("encomenda").valores).toBe("completos");
    expect(modeloDe("cotacao").valores).toBe("em_branco");
    expect(modeloDe("requisicao").valores).toBe("sem");
    expect(modeloDe("transporte").valores).toBe("sem");
  });
  it("só a encomenda pede o número e o email na fatura", () => {
    expect(modeloDe("encomenda").nota?.("ENC 2026/0001", "f@h2p.pt")).toMatch(/ENC 2026\/0001.*f@h2p\.pt/);
    expect(modeloDe("fatura").nota).toBeNull();
  });
  it("um documento aberto ou anulado nunca sai como ORIGINAL", () => {
    expect(marcaDe("encomenda", "aberto")?.texto).toBe("RASCUNHO");
    expect(marcaDe("encomenda", "anulado")?.texto).toBe("ANULADO");
    expect(marcaDe("encomenda", "fechado")?.texto).toBe("ORIGINAL");
    expect(marcaDe("transporte", "fechado")).toBeNull();
  });
  it("a ficha da empresa ganha aos dados do modelo, sem misturar moradas", () => {
    const ficha = { nome: "H2P", nif: "501442600", morada: "Rua A", codigo_postal: null, localidade: null };
    expect(empresaImpressao(ficha)).toEqual(ficha);
    expect(empresaImpressao({ ...ficha, nif: null, morada: null })).toMatchObject({ nif: "516730983", codigo_postal: "4935-405" });
  });
});
