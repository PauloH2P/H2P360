import { describe, expect, it } from "vitest";
import { acharPasta, nomeSeguro, sugerirPorFicheiro, type DonoDoc } from "@/lib/qas";

const donos: DonoDoc[] = [
  { entidade: "obra", id: "o1", nome: "IE117 · Spark" }, { entidade: "obra", id: "o2", nome: "IE11 · Outra" },
  { entidade: "subempreiteiro", id: "e1", nome: "Andre Vianna, Unipessoal Lda" },
  { entidade: "trabalhador", id: "t1", nome: "Lucas de Castro Metzner" }, { entidade: "trabalhador", id: "t2", nome: "Lucas Silva" },
  { entidade: "trabalhador", id: "t3", nome: "André Vianna" },
];
const tipos = [["ficha_epi", "trabalhador"], ["ficha_aptidao", "trabalhador"], ["titulo_residencia", "trabalhador"], ["seguro_at", "subempreiteiro"], ["nd_seg_social", "subempreiteiro"], ["pss", "obra"]]
  .map(([codigo, aplica_a]) => ({ codigo, aplica_a }));

describe("reconhecer pelo nome do ficheiro", () => {
  it.each([
    ["EPI_Lucas_Metzner_assinado.pdf", "t1", "ficha_epi"],
    ["AR 2029-- LUCAS DE CASTRO METZNER.pdf", "t1", "titulo_residencia"],
    ["FAM_Lucas_2.pdf", null, "ficha_aptidao"],
    ["Seguro AT Andre_Vianna.pdf", "e1", "seguro_at"],
    ["Certidao_SS_AndreVianna.pdf", "e1", "nd_seg_social"],
    ["PSS_IE117.pdf", "o1", "pss"],
    ["scan0001.pdf", null, null],
  ])("%s", (f, id, tipo) => { const r = sugerirPorFicheiro(f, donos, tipos); expect([r.dono?.id ?? null, r.tipo]).toEqual([id, tipo]); });
  it("com um só dono, é sempre dele", () => expect(sugerirPorFicheiro("x.pdf", [donos[3]], tipos).dono?.id).toBe("t1"));
});

describe("pasta existente", () => {
  const p = ["1_Fechados", "026_Francisco_Fernandes", "001_HUMBERTO MACIEL", "Andre_Vianna", "ObjetivoIndispensavel", "Eduardo_Cidade", "Eduardo_R_Silva"];
  it.each([
    ["Francisco Fernandes", "026_Francisco_Fernandes"], ["Humberto José Maciel", "001_HUMBERTO MACIEL"], ["André Vianna, Lda", "Andre_Vianna"],
    ["Objetivo Indispensável Lda", "ObjetivoIndispensavel"], ["Eduardo Marinho", null], ["Eduardo", null], ["Francisco Alves", null],
  ])("%s", (n, r) => expect(acharPasta(p, n)).toBe(r));
  it("duas possíveis: nenhuma", () => expect(acharPasta(["1_Rui Costa", "2_Rui_Costa"], "Rui Costa")).toBeNull());
});

it("nome seguro para o SharePoint", () => {
  expect(nomeSeguro('a/b:c*?.pdf')).toBe("a-b-c--.pdf");
  expect(nomeSeguro("../..")).toBe("-");
  expect(nomeSeguro("x".repeat(300) + ".pdf")).toHaveLength(120);
});
