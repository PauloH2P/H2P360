import { describe, expect, it } from "vitest";
import { abrirEmail } from "@/lib/email";
import { assuntoLimpo, nomePastaOrcamento, numeroSeguinte, pastaModelo, resumoPedido, textoDeHtml } from "@/lib/pedido-orcamento";
import { gerarMsg } from "../email-msg.mjs";

const buf = (b: Uint8Array) => new Uint8Array(b).buffer as ArrayBuffer;

describe("pasta e número do orçamento", () => {
  it("o número segue o maior da app ou do SharePoint, sem contar com o modelo", () => {
    expect(numeroSeguinte(["H2P003"], ["H2P1470 - R - ORÇ - X", "H2P99999 - ORÇ - XXXXXX", "H2P_1-250", "logs"])).toBe("H2P1471");
    expect(numeroSeguinte(["H2P1480"], ["H2P1470 - R - ORÇ - X"])).toBe("H2P1481");
    expect(numeroSeguinte([], [])).toBe("H2P001");
  });
  it("encontra o modelo, também com o Ç decomposto", () => {
    expect(pastaModelo(["H2P1 - R - ORÇ - A", "H2P99999 - TESTE", "H2P99999 - ORÇ - XXXXXX - - - Cópia (50)"])).toBe("H2P99999 - ORÇ - XXXXXX - - - Cópia (50)");
    expect(pastaModelo(["H2P99999 - ORÇ - XXXXXX".normalize("NFD")])).not.toBeNull();
    expect(pastaModelo(["H2P99999 - TESTE"])).toBeNull();
  });
  it("dá o nome à pasta como a equipa", () => {
    expect(nomePastaOrcamento("H2P1471", "Escola: Nova / Fase 2.", "Ângela Dias")).toBe("H2P1471 - A - ORÇ - Escola- Nova - Fase 2");
    expect(nomePastaOrcamento("H2P1471", "Hotel", null)).toBe("H2P1471 - ORÇ - Hotel");
  });
  it("escreve o resumo com os títulos de sempre", () => {
    const t = resumoPedido({ nome: "Hotel Mar", cliente: "Obras Lda", pedido_por: "Ana Sá", contacto_email: "ana@obras.example", contacto_telefone: "220000000", data_limite: "2027-01-29", local_obra: "Porto", tipo_obra: null });
    expect(t).toBe("\uFEFFDATA DE ENTREGA: 29/01/2027\r\nLOCAL DA OBRA: Porto - Hotel Mar\r\nTIPO DE OBRA: (não indicado no pedido)\r\nCLIENTE: Obras Lda - Ana Sá, tel. 220000000\r\nE-MAIL DO CLIENTE: ana@obras.example\r\n");
  });
  it("limpa o assunto e o HTML", () => {
    expect(assuntoLimpo("FW: RE: Enc.: Pedido de  orçamento")).toBe("Pedido de orçamento");
    expect(assuntoLimpo("Restauro do Teatro")).toBe("Restauro do Teatro");
    expect(textoDeHtml('<style>p{}</style><p>Bom&nbsp;dia &#231;</p><p>Peças <a href="https://x.example/a">aqui</a></p>')).toBe("Bom dia ç\nPeças aqui <https://x.example/a>");
  });
});

describe("abrir o email", () => {
  it("Outlook (.msg): dados e anexos, sem as imagens escondidas da assinatura", async () => {
    const e = await abrirEmail("Pedido.MSG", buf(gerarMsg({ assunto: "Pedido – Hotel", de: "Ana Sá", deEmail: "ana@obras.example", data: "2026-12-28T23:30:00Z", texto: "Bom dia,\r\nSegue o pedido.",
      anexos: [{ nome: "Mapa de quantidades.xlsx", dados: new Uint8Array(5000).fill(7) }, { nome: "image001.png", dados: new Uint8Array([1]), cid: "image001", escondido: true }] })));
    expect(e).toMatchObject({ assunto: "Pedido – Hotel", de: "Ana Sá", deEmail: "ana@obras.example", data: "2026-12-28", texto: "Bom dia,\r\nSegue o pedido." });
    expect(e.anexos.map((a) => [a.nome, a.dados.length])).toEqual([["Mapa de quantidades.xlsx", 5000]]);
  });
  it(".eml: dados e anexos, sem as imagens dentro do texto", async () => {
    const eml = ["From: =?utf-8?Q?Ana_S=C3=A1?= <ana@obras.example>", "Subject: Pedido", "Date: Mon, 28 Dec 2026 10:00:00 +0000", 'Content-Type: multipart/mixed; boundary="b"', "",
      "--b", "Content-Type: text/html; charset=utf-8", "", "<p>Segue o pedido.</p>",
      "--b", 'Content-Type: image/png; name="logo.png"', "Content-Disposition: inline", "Content-ID: <logo>", "Content-Transfer-Encoding: base64", "", "AQID",
      "--b", 'Content-Type: application/pdf; name="Planta.pdf"', 'Content-Disposition: attachment; filename="Planta.pdf"', "Content-Transfer-Encoding: base64", "", "AQIDBA==", "--b--", ""].join("\r\n");
    const e = await abrirEmail("p.eml", buf(Buffer.from(eml)));
    expect(e).toMatchObject({ assunto: "Pedido", de: "Ana Sá", deEmail: "ana@obras.example", data: "2026-12-28", texto: "Segue o pedido." });
    expect(e.anexos.map((a) => [a.nome, a.dados.length])).toEqual([["Planta.pdf", 4]]);
  });
  it("um ficheiro estragado dá erro", async () => {
    await expect(abrirEmail("x.msg", buf(Buffer.from("isto não é um msg")))).rejects.toThrow();
  });
});
