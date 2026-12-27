import { describe, expect, it } from "vitest";
import { codigoMae, pastasDaMatricula, pastasDeArrumo, pastasDoCodigo } from "@/lib/pastas";

const casos: [string, string, string[], string[]][] = [
  ["obra", "IE103", ["IE103  - LEIRIA SHOPPING", "IE1030 - X", "IE103.2 - Y", "IE0xx - Escritório"], ["IE103  - LEIRIA SHOPPING"]],
  ["zeros à esquerda e «_» na pasta do QAS", "IE024", ["IE24_MMC", "IE240_X", "IE124_Y"], ["IE24_MMC"]],
  ["subcódigo com ponto ou «_»", "IE016.20", ["IE016 - Obras Pequenas", "IE016.2 - NOOR", "IE016_20 - NORMAIS"], ["IE016_20 - NORMAIS"]],
  ["a obra-mãe não fica com as pastas das outras", "IE016", ["IE016 - Obras Pequenas", "IE16_37_Armazem"], ["IE016 - Obras Pequenas"]],
  ["orçamento, com qualquer estado no nome", "H2P1027", ["H2P1027 -M - ORÇ - KKR", "H2P102 - D - ORÇ - X"], ["H2P1027 -M - ORÇ - KKR"]],
  ["número repetido", "H2P1005", ["H2P1005 - D - ORÇ - Fidelidade", "H2P1005- D - ORÇ - Quinta"], ["H2P1005 - D - ORÇ - Fidelidade", "H2P1005- D - ORÇ - Quinta"]],
  ["código sem número", "ORC", ["ORC"], []],
];

describe("pasta de um registo", () => {
  it.each(casos)("%s", (_, codigo, pastas, r) => expect(pastasDoCodigo(pastas, codigo)).toEqual(r));

  it("obra-mãe de um subcódigo", () => {
    expect(codigoMae("IE024.9")).toBe("IE024");
    expect(codigoMae("IE024")).toBeNull();
  });

  it("pastas que arrumam outras", () => {
    const p = ["H2P_1-250", "H2P_751-1000", "H2P_1001-1250", "H2P_Sem Resposta", "H2P1001 - R"];
    expect(pastasDeArrumo(p, "H2P1001")).toEqual(["H2P_1001-1250", "H2P_Sem Resposta"]);
    expect(pastasDeArrumo(["1_Fechadas", "IE100_X"], "IE050")).toEqual(["1_Fechadas"]);
  });

  it("viatura pela matrícula", () => {
    const p = ["14 - RENAULT KANGOO_93-UB-42", "15 - KANGOO 2L_93-UB-42", "18 - Fiat TIPO 27-XT-06", "26 - BD-25-IQ", "ViaVerde"];
    expect(pastasDaMatricula(p, "93-UB-42")).toHaveLength(2);
    expect(pastasDaMatricula(p, "27-XT-06")).toEqual(["18 - Fiat TIPO 27-XT-06"]);
    expect(pastasDaMatricula(p, "BD-25-IQ")).toEqual(["26 - BD-25-IQ"]);
    expect(pastasDaMatricula(p, "")).toEqual([]);
  });
});
