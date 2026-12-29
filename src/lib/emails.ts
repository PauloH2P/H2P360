// Emails padrão: textos editáveis em BACKOFFICE > Emails Padrão. Aqui ficam os que existem, o texto de origem e a montagem.

export const EMAILS_PADRAO = {
  pedido_cotacao: {
    nome: "Pedido de cotação a fornecedor",
    ajuda: "Usado em Mapa Comparativo, ao registar pedidos. A lista de artigos entra no sítio de {itens}, sem os preços do orçamento. O modelo Excel com os artigos vai em anexo.",
    assunto: "{obra} - Pedido de cotação - {familia}",
    corpo: `Caro(a)(s)

Solicitamos a vossa melhor cotação para o material abaixo, destinado à obra {obra}.

{itens}

Se for mais prático, podem preencher os preços no Excel em anexo e devolvê-lo.

Agradecemos que indiquem na proposta:
- preço unitário líquido por artigo, sem IVA;
- marca e referência propostas;
- prazo de entrega, validade da proposta e condições de pagamento.

Estamos ao dispor para esclarecimentos adicionais.

Cumprimentos,
{utilizador}
H2Plus Energy`,
  },
} as const;
export type CodigoEmail = keyof typeof EMAILS_PADRAO;
export const eCodigoEmail = (v: unknown): v is CodigoEmail => typeof v === "string" && Object.hasOwn(EMAILS_PADRAO, v);

export const CAMPOS_EMAIL = {
  obra: "código e nome da obra", familia: "família do mapa", fornecedor: "nome do fornecedor", utilizador: "quem faz o pedido", itens: "lista de artigos",
} as const;

export type LinhaPedido = { artigo: string | null; descricao: string; unidade: string | null; quantidade: number };
type Dados = { obra: string; familia: string; fornecedor: string; utilizador: string };

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const qt = (v: number) => String(v).replace(".", ",");
const trocar = (t: string, d: Dados) => t.replace(/\{(obra|familia|fornecedor|utilizador)\}/g, (_, k: keyof Dados) => d[k]);

/** Assunto, texto simples e HTML do pedido. Só leva artigo, descrição e quantidade: nunca a venda nem o seco. */
export function montarPedido(modelo: { assunto: string; corpo: string }, dados: Dados, linhas: readonly LinhaPedido[]) {
  const corpo = modelo.corpo.includes("{itens}") ? modelo.corpo : `${modelo.corpo}\n\n{itens}`;
  const [antes, ...resto] = corpo.split("{itens}").map((p) => trocar(p, dados));
  const depois = resto.join("");
  const lista = linhas.map((l) => `${l.artigo ?? "-"} | ${l.descricao.replace(/\s+/g, " ")} | ${qt(l.quantidade)} ${l.unidade ?? ""}`.trimEnd()).join("\n");
  const td = 'style="border:1px solid #999;padding:4px 6px;vertical-align:top"';
  const num = 'style="border:1px solid #999;padding:4px 6px;vertical-align:top;text-align:right"';
  const tabela = `<table style="border-collapse:collapse;font-size:10pt"><tr>${["Artigo", "Descrição", "Qt.", "Un.", "Preço unit."].map((c) => `<th style="border:1px solid #999;padding:4px 6px;background:#e8eee0;text-align:left">${c}</th>`).join("")}</tr>${
    linhas.map((l) => `<tr><td ${td}>${esc(l.artigo ?? "")}</td><td ${td}>${esc(l.descricao).replace(/\r?\n/g, "<br>")}</td><td ${num}>${qt(l.quantidade)}</td><td ${td}>${esc(l.unidade ?? "")}</td><td ${num}>&nbsp;</td></tr>`).join("")}</table>`;
  const paragrafo = (t: string) => esc(t).replace(/\r?\n/g, "<br>");
  return {
    assunto: trocar(modelo.assunto, dados).replace(/\s+/g, " ").trim(),
    texto: `${antes}${lista}${depois}`,
    html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">${paragrafo(antes)}${tabela}${paragrafo(depois)}</div>`,
  };
}
