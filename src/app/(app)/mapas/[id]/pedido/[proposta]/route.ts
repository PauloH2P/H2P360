import nodemailer from "nodemailer";
import { exigir } from "@/lib/auth";
import { linhasMapa, obterMapa, propostasMapa } from "@/lib/dados/mapas";
import { obterEmailPadrao } from "@/lib/dados/emails";
import { montarPedido } from "@/lib/emails";
import { modeloMapa, nomeModeloMapa } from "@/lib/modelos-excel";

/** Rascunho do pedido de cotação (.eml). "X-Unsent" faz o Outlook abri-lo como mensagem por enviar. Leva em anexo o modelo Excel com os artigos. Nada é enviado daqui. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; proposta: string }> }) {
  const s = await exigir("mapas", "editar");
  const { id, proposta } = await params;
  const m = await obterMapa(id);
  const p = m && (await propostasMapa(id)).find((x) => x.id === proposta);
  if (!m || !p) return new Response("Pedido não encontrado.", { status: 404 });
  const [linhas, modelo] = await Promise.all([linhasMapa(id), obterEmailPadrao("pedido_cotacao")]);
  const e = montarPedido(modelo, {
    obra: `${m.obra} - ${m.obra_nome}`, familia: m.familia_nome === m.familia ? m.familia : `${m.familia} - ${m.familia_nome}`, fornecedor: p.fornecedor, utilizador: s.colaborador.nome,
  }, linhas);
  const msg = await nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" })
    .sendMail({ to: p.fornecedor_email ?? undefined, subject: e.assunto, text: e.texto, html: e.html, headers: { "X-Unsent": "1" },
      attachments: [{ filename: `${nomeModeloMapa(m)}.xlsx`, content: await modeloMapa(linhas) }] });
  const nome = `${m.obra}_${m.familia}_${p.fornecedor}`.normalize("NFD").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 100);
  return new Response(new Uint8Array(msg.message as Buffer), {
    headers: { "content-type": "message/rfc822", "content-disposition": `attachment; filename="Pedido_${nome}.eml"`, "cache-control": "no-store" },
  });
}
