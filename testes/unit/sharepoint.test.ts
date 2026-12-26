import { describe, expect, it } from "vitest";
import { normalizarPasta, pastaOpc } from "@/lib/sharepoint";

const PASTA = "https://h2plusenergy.sharepoint.com/sites/GESTAO/Documentos%20Partilhados/1_COMERCIAL/1.1%20-%20OR%C3%87AMENTOS/H2P1459%20-%20M";
const resto = "1_COMERCIAL\\1.1 - ORÇAMENTOS\\H2P1459 - M";

describe("pasta no SharePoint", () => {
  it.each([
    ["sincronizada", `C:\\Users\\Paulo.Ferreira\\H2Plus Energy Lda\\GESTAO - Documentos\\${resto}`],
    ["de outro utilizador", `C:\\Users\\Outra.Pessoa\\H2Plus Energy Lda\\GESTAO - Documentos\\${resto}\\`],
    ["atalho no OneDrive, entre aspas", `"D:\\OneDrive - H2Plus Energy Lda\\Documentos - GESTAO\\${resto}"`],
  ])("converte o caminho do computador: %s", (_, t) => expect(normalizarPasta(t)).toEqual({ link: PASTA }));

  it("limpa o endereço do browser, mesmo quando passa pelo OneDrive de quem o abriu", () => {
    const id = encodeURIComponent("/sites/GESTAO/Documentos Partilhados/1_COMERCIAL/1.1 - ORÇAMENTOS/H2P1459 - M");
    expect(normalizarPasta(`https://h2plusenergy.sharepoint.com/sites/GESTAO/Documentos%20Partilhados/Forms/AllItems.aspx?id=${id}&viewid=1`)).toEqual({ link: PASTA });
    expect(normalizarPasta(`https://h2plusenergy-my.sharepoint.com/my?id=${id}&login_hint=x`)).toEqual({ link: PASTA });
  });

  it("mantém os links do site", () => {
    const partilha = "https://h2plusenergy.sharepoint.com/:f:/s/GESTAO/Eabc?e=x1";
    expect(normalizarPasta(partilha)).toEqual({ link: partilha });
    expect(normalizarPasta(PASTA)).toEqual({ link: PASTA });
  });

  it.each([
    ["https://h2plusenergy-my.sharepoint.com/personal/paulo_ferreira_h2p_pt1/Documents/1_COMERCIAL", "OneDrive pessoal"],
    ["https://h2plusenergy-my.sharepoint.com/my?id=%2Fpersonal%2Fpaulo%2FDocuments", "OneDrive pessoal"],
    ["https://1drv.ms/f/abc", "OneDrive pessoal"],
    ["C:\\Users\\Paulo.Ferreira\\Desktop\\Obra", "só existe no seu computador"],
    ["C:\\X\\GESTAO - Documentos\\..\\Y", "só existe no seu computador"],
    ["http://h2plusenergy.sharepoint.com/sites/GESTAO", "https://"],
    ["javascript:alert(1)", "https://"],
    ["pasta", "https://"],
  ])("recusa %s", (t, erro) => expect(normalizarPasta(t)).toEqual({ erro: expect.stringContaining(erro) }));

  it("o campo é opcional", () => {
    expect(pastaOpc.parse("  ")).toBeNull();
    expect(pastaOpc.parse(undefined)).toBeNull();
    expect(pastaOpc.safeParse("pasta").success).toBe(false);
  });
});
