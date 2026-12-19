/**
 * Validação de ficheiros enviados (para fotos de avarias, faturas, etc.).
 * Confirma o tipo pelo conteúdo real do ficheiro (assinatura / "magic bytes"), não pelo nome
 * nem pelo tipo que o browser diz, e limita o tamanho.
 */
export type TipoPermitido = "jpeg" | "png" | "webp" | "pdf";

const ASSINATURAS: Record<TipoPermitido, { mime: string; ext: string; testa: (b: Uint8Array) => boolean }> = {
  jpeg: { mime: "image/jpeg", ext: "jpg", testa: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: "image/png", ext: "png", testa: (b) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v) },
  webp: {
    mime: "image/webp", ext: "webp",
    testa: (b) => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  },
  pdf: { mime: "application/pdf", ext: "pdf", testa: (b) => String.fromCharCode(...b.slice(0, 5)) === "%PDF-" },
};

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

export type ResultadoUpload =
  | { ok: true; mime: string; ext: string; bytes: Uint8Array; nomeSeguro: string }
  | { ok: false; erro: string };

export async function validarUpload(
  ficheiro: unknown,
  { tipos = ["jpeg", "png", "webp", "pdf"] as TipoPermitido[], maxBytes = UPLOAD_MAX_BYTES } = {},
): Promise<ResultadoUpload> {
  if (!(ficheiro instanceof Blob) || ficheiro.size === 0) return { ok: false, erro: "Nenhum ficheiro enviado." };
  if (ficheiro.size > maxBytes) return { ok: false, erro: `O ficheiro é maior que ${Math.round(maxBytes / 1024 / 1024)} MB.` };
  const bytes = new Uint8Array(await ficheiro.arrayBuffer());
  const tipo = tipos.find((t) => ASSINATURAS[t].testa(bytes));
  if (!tipo) return { ok: false, erro: `Tipo de ficheiro não permitido. Aceites: ${tipos.join(", ")}.` };
  const { mime, ext } = ASSINATURAS[tipo];
  // Nome gerado pelo servidor: nunca se usa o nome original como caminho.
  const nomeSeguro = `${crypto.randomUUID()}.${ext}`;
  return { ok: true, mime, ext, bytes, nomeSeguro };
}
