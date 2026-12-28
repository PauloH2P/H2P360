import { z } from "zod";
import { getSessao } from "@/lib/auth";
import { mensagemErro } from "@/lib/dados/erros";
import { clientesParaReconhecer } from "@/lib/dados/empresas";
import { encontrarEntidade } from "@/lib/documentos";
import { leituraConfigurada, lerPedidoIA } from "@/lib/leitura-ia";
import { MAX_TEXTO_EMAIL } from "@/lib/pedido-orcamento";
import { podeTodos } from "@/lib/permissoes";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { registarEvento } from "@/lib/seguranca/registo";

export type RespostaPedido = { erro: string } | {
  nome: string | null; cliente_id: string | null; cliente_nome: string | null; pedido_por: string | null; contacto_email: string | null; contacto_telefone: string | null;
  data_pedido: string | null; data_limite: string | null; local_obra: string | null; tipo_obra: string | null; notas: string | null; avisos: string[];
};

const esquema = z.object({
  assunto: z.string().max(1000), de: z.string().max(500), data: z.string().max(40).nullable(), texto: z.string().max(MAX_TEXTO_EMAIL), anexos: z.array(z.string().max(300)).max(200),
});
const falha = (erro: string, status = 200) => Response.json({ erro } satisfies RespostaPedido, { status });
const dataIso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const curto = (v: string | null, max: number) => v?.trim().slice(0, max) || null;

/** Lê o texto de um email com a API do Claude, para preencher o orçamento novo. Não grava nada. A origem do pedido é validada em src/proxy.ts. */
export async function POST(req: Request) {
  const s = await getSessao();
  if (!podeTodos(s, "comercial", "criar")) return falha("Sem permissão para criar orçamentos.", 403);
  const v = esquema.safeParse(await req.json().catch(() => null));
  if (!v.success) return falha("Não foi possível ler o email.");
  if (!(await leituraConfigurada())) return falha("A leitura automática não está configurada.");
  if (!(await dentroDoLimite(`leitura-pedido:${s.colaborador.id}`, 60, 3600))) return falha("Já leu muitos emails na última hora. Preencha à mão ou tente mais tarde.");
  const e = v.data;
  try {
    const l = await lerPedidoIA(`De: ${e.de}\nData: ${e.data ?? "?"}\nAssunto: ${e.assunto}\nAnexos: ${e.anexos.join("; ") || "nenhum"}\n\n${e.texto}`);
    await registarEvento("leitura_documento", "info", { colaboradorId: s.colaborador.id, detalhe: { origem: "pedido-orcamento", caracteres: e.texto.length } }).catch(() => {});
    return Response.json({
      nome: curto(l.obra, 200), cliente_id: encontrarEntidade(await clientesParaReconhecer(), l.cliente_nome, l.cliente_nif)?.id ?? null, cliente_nome: curto(l.cliente_nome, 200),
      pedido_por: curto(l.contacto_nome, 100), contacto_email: curto(l.contacto_email, 254), contacto_telefone: curto(l.contacto_telefone, 40),
      data_pedido: dataIso(l.data_pedido), data_limite: dataIso(l.data_limite), local_obra: curto(l.local_obra, 300), tipo_obra: curto(l.tipo_obra, 100),
      notas: curto(l.notas, 4000), avisos: l.avisos.slice(0, 6).map((a) => a.slice(0, 300)),
    } satisfies RespostaPedido);
  } catch (x) {
    return falha(mensagemErro(x, "A leitura automática falhou. Preencha à mão."));
  }
}
