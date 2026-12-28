import { textoDeHtml } from "@/lib/pedido-orcamento";

// Abre um email do Outlook (.msg) ou .eml e separa os anexos. Corre no browser: os emails com projetos passam
// dos 4,5 MB que o Vercel aceita por pedido, e assim só o texto vai para a leitura.

export type Anexo = { nome: string; dados: Uint8Array };
export type Email = { assunto: string; de: string; deEmail: string | null; data: string | null; texto: string; anexos: Anexo[] };

export const EXTENSOES_EMAIL = ".msg,.eml";
export const eEmail = (nome: string) => /\.(msg|eml)$/i.test(nome);

const endereco = (v?: string | null) => (v && /^[^\s@]+@[^\s@]+$/.test(v) ? v : null);
const dia = (v?: string | null) => {
  const t = v ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? null : new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
};

export async function abrirEmail(nome: string, dados: ArrayBuffer): Promise<Email> {
  return /\.msg$/i.test(nome) ? abrirMsg(dados) : abrirEml(dados);
}

async function abrirMsg(dados: ArrayBuffer): Promise<Email> {
  const m = await import("@kenjiuno/msgreader");
  // O pacote é CommonJS: conforme o empacotador, a classe vem em default ou em default.default.
  const Leitor = ((m.default as unknown as { default?: typeof m.default }).default ?? m.default);
  const leitor = new Leitor(dados);
  const d = leitor.getFileData();
  if (d.error) throw new Error(d.error);
  const html = d.bodyHtml ?? (d.html && new TextDecoder().decode(d.html));
  const anexos: Anexo[] = [];
  for (const a of d.attachments ?? []) {
    // Logótipos das assinaturas: escondidos ou usados dentro do texto.
    const imagem = /\.(png|jpe?g|gif|bmp)$/i.test(a.fileName ?? a.name ?? "");
    if (a.attachmentHidden || (imagem && a.pidContentId && html?.includes(`cid:${a.pidContentId}`))) continue;
    const x = leitor.getAttachment(a);
    if (x.content?.length) anexos.push({ nome: x.fileName || a.name || "anexo", dados: x.content });
  }
  return {
    assunto: d.subject ?? "", de: d.senderName ?? "", deEmail: endereco(d.senderSmtpAddress) ?? endereco(d.senderEmail),
    data: dia(d.messageDeliveryTime ?? d.clientSubmitTime ?? d.creationTime), texto: d.body?.trim() || (html ? textoDeHtml(html) : ""), anexos,
  };
}

async function abrirEml(dados: ArrayBuffer): Promise<Email> {
  const { default: PostalMime } = await import("postal-mime");
  const e = await PostalMime.parse(dados, { attachmentEncoding: "arraybuffer" });
  const anexos = e.attachments
    .filter((a) => !(a.mimeType.startsWith("image/") && (a.disposition === "inline" || a.related)))
    .map((a, i) => ({ nome: a.filename || (a.mimeType === "message/rfc822" ? `email ${i + 1}.eml` : `anexo ${i + 1}`), dados: new Uint8Array(a.content as ArrayBuffer) }))
    .filter((a) => a.dados.length);
  return { assunto: e.subject ?? "", de: e.from?.name || e.from?.address || "", deEmail: endereco(e.from?.address), data: dia(e.date), texto: e.text?.trim() || textoDeHtml(e.html ?? ""), anexos };
}
