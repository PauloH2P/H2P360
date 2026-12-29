import { describe, expect, it } from "vitest";
import { enderecoTOConline, lerAutorizacao, lerSeries, urlRecurso } from "@/lib/toconline";

describe("TOConline", () => {
  it("só aceita endereços https de toconline.pt", () => {
    expect(enderecoTOConline(" https://app10.toconline.pt/oauth/ ")).toBe("https://app10.toconline.pt/oauth");
    for (const u of ["http://app10.toconline.pt/oauth", "https://toconline.pt.mau.com", "https://mautoconline.pt", "https://x@app.toconline.pt", "https://app.toconline.pt:8443", "http://localhost:4012", "app10.toconline.pt", ""]) {
      expect(enderecoTOConline(u), u).toBeNull();
    }
    expect(enderecoTOConline("http://localhost:4012/oauth", "http://localhost:4012")).toBe("http://localhost:4012/oauth");
    expect(enderecoTOConline("http://localhost:9999/oauth", "http://localhost:4012")).toBeNull();
  });
  it("junta o recurso com ou sem /api no endereço", () => {
    expect(urlRecurso("https://api10.toconline.pt", "x")).toBe("https://api10.toconline.pt/api/x");
    expect(urlRecurso("https://api10.toconline.pt/api", "x")).toBe("https://api10.toconline.pt/api/x");
  });
  it("lê as séries ativas", () => {
    expect(lerSeries({ data: [{ id: "1", attributes: { document_type: "GT", prefix: "2026", active: true } }, { attributes: { document_type: "FT", prefix: "V", active: false } }] })).toEqual([{ tipo: "GT", nome: "2026" }]);
    expect(lerSeries([{ document_type: "FT", prefix: "2026" }])).toEqual([{ tipo: "FT", nome: "2026" }]);
    expect(lerSeries({ errors: [] })).toBeNull();
  });
  it("tira o código ou o motivo da recusa do reencaminhamento", () => {
    const b = "https://app14.toconline.pt/oauth";
    expect(lerAutorizacao("http://127.0.0.1:4080/oauth/callback?code=abc", b)).toEqual({ codigo: "abc", erro: null });
    expect(lerAutorizacao("/erro?error=redirect_uri_mismatch%0A1", b)).toEqual({ codigo: null, erro: "redirect_uri_mismatch" });
    expect(lerAutorizacao(null, b)).toEqual({ codigo: null, erro: null });
  });
});
