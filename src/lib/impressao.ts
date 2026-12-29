// Modelos de impressão dos documentos, a partir da encomenda a fornecedor do Portal H2P (IE114/5161).
// O aspeto é comum (src/components/FolhaDocumento.tsx); aqui diz-se o que muda em cada tipo. Sem acesso à BD.
import type { Natureza } from "@/lib/documentos";

export type ModeloImpressao = {
  /** completos: preços e totais; em_branco: colunas por preencher pelo fornecedor; sem: só quantidades. */
  valores: "completos" | "em_branco" | "sem";
  /** Indicação por baixo do número quando o documento está fechado. */
  marca: string | null;
  /** Texto a vermelho no fundo da folha. */
  nota: ((numero: string, emailFaturas: string) => string) | null;
};

export const MODELOS: Record<Natureza, ModeloImpressao> = {
  requisicao: { valores: "sem", marca: "ORIGINAL", nota: null },
  cotacao: { valores: "em_branco", marca: "ORIGINAL", nota: (n) => `Indique o número ${n} na vossa proposta.` },
  encomenda: {
    valores: "completos", marca: "ORIGINAL",
    nota: (n, email) => `É obrigatório que a fatura contenha o número ${n} e seja remetida para o email ${email}, para efeitos de processamento e validação.`,
  },
  guia: { valores: "completos", marca: "ORIGINAL", nota: null },
  // O original é a fatura do fornecedor: isto é só o nosso registo.
  fatura: { valores: "completos", marca: "REGISTO INTERNO", nota: null },
  // O que a torna válida é o código da AT, que tem linha própria.
  transporte: { valores: "sem", marca: null, nota: null },
  outro: { valores: "completos", marca: null, nota: null },
};
export const modeloDe = (natureza: string): ModeloImpressao => MODELOS[natureza as Natureza] ?? MODELOS.outro;

export function marcaDe(natureza: string, estado: string): { texto: string; aviso: boolean } | null {
  if (estado === "anulado") return { texto: "ANULADO", aviso: true };
  if (estado !== "fechado") return { texto: "RASCUNHO", aviso: true };
  const { marca } = modeloDe(natureza);
  return marca ? { texto: marca, aviso: false } : null;
}

export type EmpresaImpressao = { nome: string; nif: string | null; morada: string | null; codigo_postal: string | null; localidade: string | null };
/** Dados da H2P tal como estão no modelo; valem enquanto a ficha da empresa não os tiver. */
const H2P = { nif: "516730983", morada: "Beco Serra da Quinta, 7, Vila Nova de Anha", codigo_postal: "4935-405", localidade: "Viana do Castelo" };

export function empresaImpressao(e: EmpresaImpressao | null): EmpresaImpressao {
  const nome = e?.nome || "H2Plus Energy, Lda";
  // A morada vai toda da ficha ou toda do modelo, para não misturar as duas.
  const local = e?.morada ? { morada: e.morada, codigo_postal: e.codigo_postal, localidade: e.localidade }
    : { morada: H2P.morada, codigo_postal: H2P.codigo_postal, localidade: H2P.localidade };
  return { nome, nif: e?.nif || H2P.nif, ...local };
}

/** 1234.5 → "1 234,50" (sem símbolo, como nas colunas do modelo). */
export const valor = (v: number, casas = 2) => v.toLocaleString("pt-PT", { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: "always" });
