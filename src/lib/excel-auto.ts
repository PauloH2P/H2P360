import "server-only";
import { larguraNumaPagina } from "@/lib/excel-impressao";
import { nomeDiaSemana, porDia, totaisAuto, totalLinha, type LinhaAuto } from "@/lib/autos-horas";
import { LOGO_PNG } from "@/lib/logo-png";

// Excel do auto de horas de um subempreiteiro, com a disposição da folha "Auto" do projeto Folhas_Ponto.

export type DadosExcelAuto = {
  empresa: string; obra: string; obra_nome: string; inicio: string; fim: string; observacoes: string | null; validado: string | null; linhas: readonly LinhaAuto[];
};
const EURO = "#,##0.00\\ \\€";

export async function excelAuto(a: DadosExcelAuto): Promise<Buffer> {
  const { default: escrever } = await import("write-excel-file/node");
  const meio = { alignVertical: "center", align: "center", fontSize: 11 };
  const borda = { leftBorderStyle: "dotted", rightBorderStyle: "dotted", topBorderStyle: "thin", bottomBorderStyle: "thin" };
  const pontilhado = { ...borda, topBorderStyle: "dotted", bottomBorderStyle: "dotted" };
  const campo = (rotulo: string, valor: string) => [
    { value: rotulo, type: String, ...meio }, { value: valor, type: String, fontWeight: "bold", columnSpan: 4, bottomBorderStyle: "thin", fontSize: 11 }, null, null, null,
  ];
  const linhas: unknown[][] = [
    [{ value: "REGISTO MENSAL HORAS", type: String, ...meio, fontWeight: "bold", fontSize: 14, columnSpan: 5 }], [],
    campo("Empresa", a.empresa), [], campo("Empreitada", `${a.obra} - ${a.obra_nome}`), [],
    ["Data", "Dia Mês", "Dia Semana", "Funcionário", "Horas", "Valor", "Total"].map((value) => ({ value, type: String, ...meio, ...borda })),
  ];
  for (const { data, linhas: doDia } of porDia(a.inicio, a.fim, a.linhas)) {
    // Um dia sem trabalho ocupa uma linha vazia; um dia com trabalho, uma linha por funcionário.
    (doDia.length ? doDia : [null]).forEach((l, i) => {
      const r = linhas.length + 1;
      const junta = { ...meio, ...borda, ...(doDia.length > 1 ? { rowSpan: doDia.length } : {}) };
      const b = doDia.length < 2 ? borda : { ...pontilhado, ...(i === 0 ? { topBorderStyle: "thin" } : {}), ...(i === doDia.length - 1 ? { bottomBorderStyle: "thin" } : {}) };
      linhas.push([
        ...(i === 0 ? [
          { value: new Date(`${data}T00:00:00Z`), type: Date, format: "dd/mm/yyyy", ...junta }, { value: Number(data.slice(8)), type: Number, ...junta },
          { value: nomeDiaSemana(data), type: String, ...junta },
        ] : [null, null, null]),
        l ? { value: l.funcionario, type: String, ...meio, ...b } : { ...b },
        l ? { value: l.horas, type: Number, format: "0.00", ...meio, ...b } : { ...b },
        l ? { value: l.valor_hora, type: Number, format: EURO, ...meio, align: "right", ...b } : { ...b },
        { formula: `IF(OR(E${r}="",F${r}=""),"",E${r}*F${r})`, type: Number, ...(l ? { value: totalLinha(l) } : {}), format: EURO, ...meio, align: "right", ...b },
      ]);
    });
  }
  const ultima = linhas.length, t = totaisAuto(a.linhas);
  linhas.push([], [null, null, null, { value: "TOTAL", type: String, ...meio, align: "right" },
    { formula: `SUM(E8:E${ultima})`, type: Number, value: t.horas, format: "0.00", fontWeight: "bold", ...meio, borderStyle: "medium" }, null,
    { formula: `SUM(G8:G${ultima})`, type: Number, value: t.valor, format: EURO, fontWeight: "bold", ...meio, align: "right", borderStyle: "medium" }], [],
  campo("Validado Por:", a.validado ?? ""), [], [],
  [{ value: "OBSERVAÇÕES", type: String, ...meio, alignVertical: "top" }, { value: a.observacoes ?? "", type: String, wrap: true, alignVertical: "top", columnSpan: 4, rowSpan: 4, borderStyle: "thin" }], [], [], []);
  const altura = 84;
  return escrever(linhas as never, {
    sheet: "Auto", columns: [15, 9, 16.7, 26, 10.7, 10.7, 12].map((width) => ({ width })), orientation: "portrait", showGridLines: false,
    images: [{ content: Buffer.from(LOGO_PNG.base64, "base64"), contentType: "image/png", width: Math.round((LOGO_PNG.largura / LOGO_PNG.altura) * altura), height: altura, dpi: 96, anchor: { row: 1, column: 6 }, offsetX: 15, offsetY: 4 }],
  } as never, { features: [larguraNumaPagina] }).toBuffer();
}
