import "server-only";
import type { ArtigoBase, PrecoBase } from "@/lib/artigos-excel";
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

/** Lista geral de artigos: descarrega-se, altera-se e carrega-se outra vez (os títulos são os de src/lib/artigos-excel.ts). */
export const excelArtigos = (artigos: readonly ArtigoBase[]) => excel("Artigos", [
  { titulo: "Referência", largura: 20 }, { titulo: "Designação", largura: 60 }, { titulo: "Família", largura: 10 }, { titulo: "Unidade", largura: 10 }, { titulo: "Marca", largura: 18 },
  { titulo: "Preço de custo", largura: 15 }, { titulo: "Preço 1", largura: 12 }, { titulo: "Preço 2", largura: 12 }, { titulo: "Preço 3", largura: 12 },
  { titulo: "Nas requisições", largura: 16 }, { titulo: "Estado", largura: 10 },
], artigos.map((a) => [a.referencia, a.designacao, a.familia_codigo, a.unidade, a.marca, a.preco_custo, a.preco1, a.preco2, a.preco3, a.visivel_app ? "Sim" : "Não", a.ativo ? "Ativo" : "Inativo"]), [
  "A Referência identifica o artigo: se já existe na app, é atualizado; se não existe, é criado.",
  "Uma célula vazia não apaga nada: fica o que está na app. Um artigo que não esteja no ficheiro também não é apagado.",
  "Família: o código que está em Famílias. Unidade: o código que está em Unidades de medida.",
  "Um artigo novo precisa de Referência e Designação. Os preços são sem IVA.",
  "Não altere os títulos das colunas. Pode apagar as colunas de que não precisa, menos a Referência.",
]);

/** Lista de um fornecedor: os artigos da lista geral com o preço dele (vazio nos que ainda não têm). */
export const excelFornecedor = (linhas: readonly (Pick<ArtigoBase, "referencia" | "designacao" | "familia_codigo" | "unidade"> & Partial<PrecoBase>)[]) => excel("Artigos", [
  { titulo: "Referência H2P", largura: 20 }, { titulo: "Referência do fornecedor", largura: 24 }, { titulo: "Designação", largura: 60 }, { titulo: "Família", largura: 10 },
  { titulo: "Unidade", largura: 10 }, { titulo: "Preço", largura: 12 }, { titulo: "Desconto %", largura: 12 },
], linhas.map((l) => [l.referencia, l.referencia_fornecedor ?? null, l.designacao, l.familia_codigo, l.unidade, l.preco ?? null, l.desconto_pct || null]), [
  "Preencha o Preço (de tabela, sem IVA) e, se houver, o Desconto %. As linhas sem preço são ignoradas.",
  "Se o artigo já existe, só muda o preço deste fornecedor. A designação, a família e a unidade alteram-se na lista geral de artigos.",
  "Se o artigo não existe, é criado na lista geral: precisa de referência, Designação e Família.",
  "Uma célula vazia não apaga nada. Para tirar um preço, use o botão Remover na app.",
  "Não altere os títulos das colunas.",
]);

export const respostaExcel = (b: Buffer, nome: string) => new Response(new Uint8Array(b), {
  headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename="${nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 100)}.xlsx"`,
    "cache-control": "no-store",
  },
});
