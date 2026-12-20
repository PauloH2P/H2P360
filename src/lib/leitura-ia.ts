import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { env } from "@/lib/env";
import { ErroApp } from "@/lib/dados/erros";
import { lerConfiguracao } from "@/lib/dados/tabelas";

// Leitura de documentos de fornecedor (propostas, encomendas, guias, faturas) com a API do Claude.
// Só corre no servidor: a chave nunca chega ao browser. Nada é gravado aqui; quem chama mostra o resultado para rever.

const MODELO = "claude-opus-5-5";

export const esquemaLeitura = z.object({
  tipo_documento: z.enum(["proposta", "orcamento", "encomenda", "guia", "fatura", "requisicao", "outro"])
    .describe("Que documento é: proposta/orçamento do fornecedor, nota de encomenda, guia de remessa/transporte, fatura, requisição interna, ou outro."),
  entidade_nome: z.string().nullable().describe("Nome da empresa que emitiu o documento (fornecedor), tal como aparece. Nunca a H2Plus Energy."),
  entidade_nif: z.string().nullable().describe("NIF/NIPC do emissor, só dígitos. Nunca o NIF da H2Plus."),
  numero_documento: z.string().nullable().describe("Número do documento do fornecedor (ex.: proposta n.º, FT 2026/123)."),
  data: z.string().nullable().describe("Data do documento em AAAA-MM-DD."),
  obra: z.string().nullable().describe("Referência ou nome de obra mencionado (ex.: IE123, nome da obra, local de entrega)."),
  observacoes: z.string().nullable().describe("Condições úteis numa linha cada: prazo de entrega, validade, condições de pagamento, portes. Em português de Portugal."),
  linhas: z.array(z.object({
    referencia: z.string().nullable().describe("Código/referência do artigo, se existir."),
    designacao: z.string().describe("Descrição do artigo ou serviço."),
    quantidade: z.number().describe("Quantidade. Se não houver, 1."),
    unidade: z.string().nullable().describe("Unidade: un, m, m2, m3, ml, kg, t, l, cx, rolo, cj, vg, h, dia."),
    preco_unitario: z.number().nullable().describe("Preço unitário sem IVA, antes do desconto da linha."),
    desconto_pct: z.number().nullable().describe("Desconto da linha em percentagem (0 a 100)."),
    iva_pct: z.number().nullable().describe("Taxa de IVA da linha em percentagem (ex.: 23)."),
  })).describe("Uma entrada por linha de artigo, pela ordem do documento. Sem linhas de subtotal, portes só se forem cobrados em linha."),
  total_sem_iva: z.number().nullable().describe("Total líquido sem IVA indicado no documento."),
  total_com_iva: z.number().nullable().describe("Total com IVA indicado no documento."),
  avisos: z.array(z.string()).describe("Dúvidas de leitura em português de Portugal (texto ilegível, valores ambíguos, páginas em falta). Vazio se não houver."),
});
export type Leitura = z.infer<typeof esquemaLeitura>;

const INSTRUCOES = `Lês documentos comerciais de fornecedores para a H2Plus Energy Lda (empresa de construção e instalações em Portugal) e devolves os dados para preencher um documento de compras.
Regras:
- Copia valores tal como estão; não inventes. Se um campo não existe no documento, devolve null.
- O emissor é o fornecedor; a H2Plus é o cliente e nunca é a entidade.
- Números em formato português (1.234,56) convertem-se para 1234.56.
- Preço unitário é sem IVA e antes do desconto da linha. Se só houver o total da linha, calcula o unitário = total / quantidade e diz isso em avisos.
- Desconto global no rodapé: aplica-o como desconto_pct em todas as linhas e diz isso em avisos.
- Ignora linhas de subtotal, transporte de página e totais.
- Escreve avisos e observações em português de Portugal, curtos.`;

/** A chave vem de BACKOFFICE > Configurações; se lá estiver vazia, usa a variável de ambiente ANTHROPIC_API_KEY. */
async function chave() {
  return (await lerConfiguracao("anthropic_api_key").catch(() => null)) || env().ANTHROPIC_API_KEY;
}
export const leituraConfigurada = async () => !!(await chave());

export type Ficheiro = { tipo: "pdf" | "imagem" | "texto"; mime: string; dados: Buffer | string; nome: string };

export async function lerDocumentoIA(f: Ficheiro): Promise<Leitura> {
  const apiKey = await chave();
  if (!apiKey) throw new ErroApp("A leitura automática ainda não está configurada (falta a chave da API do Claude em BACKOFFICE → Configurações).");
  const client = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 1 });

  const conteudo: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (f.tipo === "pdf") {
    conteudo.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: (f.dados as Buffer).toString("base64") } });
  } else if (f.tipo === "imagem") {
    conteudo.push({ type: "image", source: { type: "base64", media_type: f.mime as "image/png", data: (f.dados as Buffer).toString("base64") } });
  } else {
    conteudo.push({ type: "text", text: `Conteúdo da folha de cálculo "${f.nome}" (uma linha por linha da folha, colunas separadas por " | "):\n\n${f.dados as string}` });
  }
  conteudo.push({ type: "text", text: "Extrai os dados deste documento." });

  let r;
  try {
    r = await client.beta.messages.parse({
      model: MODELO,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(esquemaLeitura) },
      system: INSTRUCOES,
      messages: [{ role: "user", content: conteudo }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new ErroApp("A chave da API do Claude não é válida. Confirme-a em BACKOFFICE → Configurações.");
    if (e instanceof Anthropic.RateLimitError) throw new ErroApp("A leitura automática está ocupada. Tente daqui a um minuto.");
    if (e instanceof Anthropic.BadRequestError) throw new ErroApp("O Claude não conseguiu abrir este ficheiro. Confirme que não está protegido por password.");
    if (e instanceof Anthropic.APIError) throw new ErroApp("A leitura automática falhou. Tente outra vez.");
    throw new ErroApp("Não foi possível contactar o serviço de leitura. Tente outra vez.");
  }
  if (r.stop_reason === "refusal") throw new ErroApp("O documento não pôde ser lido automaticamente. Preencha à mão.");
  if (r.stop_reason === "max_tokens") throw new ErroApp("O documento é demasiado longo para ler de uma vez. Divida-o ou use Importar linhas XLS.");
  if (!r.parsed_output) throw new ErroApp("A leitura não devolveu dados válidos. Tente outra vez.");
  return r.parsed_output;
}
