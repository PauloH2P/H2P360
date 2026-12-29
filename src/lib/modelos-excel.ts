import "server-only";
import type { LinhaPedido } from "@/lib/emails";

// Modelos de Excel para descarregar. Os cabeçalhos têm de ser os que lerLinhasXls reconhece (testes/unit/pedidos.test.ts confirma).

type Coluna = { titulo: string; largura: number };
type Celula = string | number | null;

async function excel(folha: string, colunas: Coluna[], linhas: Celula[][], ajuda: string[]): Promise<Buffer> {
  const { default: escrever } = await import("write-excel-file/node");
  const cab = colunas.map((c) => ({ value: c.titulo, fontWeight: "bold" as const, backgroundColor: "#D7E4C8" }));
  const corpo = linhas.map((l) => l.map((v) => (v === null ? null : typeof v === "number" ? { value: v } : { value: v, type: String, wrap: true, alignVertical: "top" as const })));
  return escrever([
    { sheet: folha, data: [cab, ...corpo], columns: colunas.map((c) => ({ width: c.largura })), stickyRowsCount: 1 },
    { sheet: "Instruções", data: ajuda.map((t) => [t]), columns: [{ width: 110 }] },
  ]).toBuffer();
}

/** Modelo da proposta de um mapa: leva os artigos do mapa e deixa o preço e o desconto por preencher. Sem venda nem seco. */
export const modeloMapa = (linhas: readonly LinhaPedido[]) => excel("Proposta", [
  { titulo: "Artigo", largura: 12 }, { titulo: "Descrição", largura: 70 }, { titulo: "Qt.", largura: 10 }, { titulo: "Un.", largura: 8 },
  { titulo: "Preço unit.", largura: 14 }, { titulo: "Desconto %", largura: 12 },
], linhas.map((l) => [l.artigo, l.descricao, l.quantidade, l.unidade, null, null]), [
  "Preencha só as colunas Preço unit. (sem IVA) e Desconto %.",
  "Não altere os títulos das colunas, o Artigo nem a Descrição: servem para reconhecer cada linha.",
  "Deixe o preço vazio nos artigos que não cota.",
]);

export const nomeModeloMapa = (m: { obra: string; familia: string }) => `Proposta_${m.obra}_${m.familia}`;

/** Modelo das linhas de um documento (encomenda, requisição, fatura): só os títulos. */
export const modeloDocumento = () => excel("Linhas", [
  { titulo: "Referência", largura: 18 }, { titulo: "Designação", largura: 60 }, { titulo: "Quantidade", largura: 12 }, { titulo: "Unidade", largura: 10 },
  { titulo: "Preço unitário", largura: 15 }, { titulo: "Desconto %", largura: 12 },
], [], [
  "Uma linha por artigo, a partir da linha 2 da folha Linhas. Não altere os títulos das colunas.",
  "Obrigatórios: Designação (ou Referência) e Quantidade. O preço é sem IVA; a taxa de IVA escolhe-se na app.",
  "Máximo de 500 linhas.",
]);

export const respostaExcel = (b: Buffer, nome: string) => new Response(new Uint8Array(b), {
  headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename="${nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 100)}.xlsx"`,
    "cache-control": "no-store",
  },
});
