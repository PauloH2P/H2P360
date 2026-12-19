import { describe, expect, it } from "vitest";
import { validarUpload } from "@/lib/seguranca/upload";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe("uploads", () => {
  it("aceita pelo conteúdo e gera nome seguro", async () => {
    const r = await validarUpload(new File([png], "../../etc/passwd.png", { type: "image/png" }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.nomeSeguro).toMatch(/^[0-9a-f-]{36}\.png$/);
  });
  it("recusa ficheiro disfarçado (HTML com extensão .jpg e tipo image/jpeg)", async () => {
    const r = await validarUpload(new File(["<script>alert(1)</script>"], "foto.jpg", { type: "image/jpeg" }));
    expect(r.ok).toBe(false);
  });
  it("recusa ficheiros grandes, vazios e tipos não pedidos", async () => {
    expect((await validarUpload(new File([new Uint8Array(6 * 1024 * 1024)], "a.png"))).ok).toBe(false);
    expect((await validarUpload(new File([], "a.png"))).ok).toBe(false);
    expect((await validarUpload("texto")).ok).toBe(false);
    expect((await validarUpload(new File([png], "a.png"), { tipos: ["pdf"] })).ok).toBe(false);
  });
});
