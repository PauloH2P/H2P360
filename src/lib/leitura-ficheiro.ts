import "server-only";
import { lerCsv } from "@/lib/documentos";
import { MAX_BYTES_QAS } from "@/lib/qas";

/** Primeira folha de um .xlsx/.xlsm ou um .csv. */
export async function lerFolha(f: File): Promise<{ folha: unknown[][] } | { erro: string }> {
  const nome = f.name.toLowerCase();
  try {
    const buf = Buffer.from(await f.arrayBuffer());
    if (nome.endsWith(".csv")) return { folha: lerCsv(buf.toString("utf8")) };
    if (nome.endsWith(".xlsx") || nome.endsWith(".xlsm")) {
      // Um .xlsx é um ZIP: confirma a assinatura antes de o abrir.
      if (!(buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)) return { erro: "O ficheiro não é um Excel .xlsx válido." };
      const { readSheet } = await import("read-excel-file/node");
      return { folha: (await readSheet(buf)) as unknown[][] };
    }
    return { erro: "Formato não suportado: use .xlsx (no Excel, Guardar como → Livro do Excel) ou .csv." };
  } catch {
    return { erro: "Não foi possível ler o ficheiro. Confirme que é um Excel .xlsx válido." };
  }
}

export const folhaTexto = (folha: unknown[][]) =>
  folha.slice(0, 600).map((row) => row.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? ""))).join(" | ")).join("\n");

/** Confirma o tipo pelos primeiros bytes, não só pela extensão. */
export function tipoFicheiro(buf: Buffer): { tipo: "pdf" | "imagem"; mime: string } | { erro: string } {
  const ini = buf.subarray(0, 12);
  if (ini.subarray(0, 5).toString("latin1") === "%PDF-") return { tipo: "pdf", mime: "application/pdf" };
  const mime = ini[0] === 0xff && ini[1] === 0xd8 ? "image/jpeg"
    : ini.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "image/png"
    : ini.subarray(0, 4).toString("latin1") === "RIFF" && ini.subarray(8, 12).toString("latin1") === "WEBP" ? "image/webp" : null;
  if (!mime) return { erro: "Formato não suportado. Use PDF, JPG, PNG, WEBP, Excel (.xlsx) ou CSV." };
  if (buf.length > 5 * 1024 * 1024) return { erro: "A fotografia tem mais de 5 MB. Tire-a com menos resolução." };
  return { tipo: "imagem", mime };
}

const FOLHAS: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12", csv: "text/csv",
};
/** Ficheiro de um formulário, para arquivar no SharePoint: PDF, imagem ou folha de cálculo. Null se não veio nenhum. */
export async function ficheiroDeLeitura(f: unknown): Promise<{ nome: string; mime: string; dados: Buffer } | { erro: string } | null> {
  if (!(f instanceof File) || !f.size) return null;
  if (f.size > MAX_BYTES_QAS) return { erro: "O ficheiro tem mais de 4 MB." };
  const dados = Buffer.from(await f.arrayBuffer());
  const ext = f.name.toLowerCase().match(/\.([a-z]+)$/)?.[1] ?? "";
  if (ext === "csv" || ((ext === "xlsx" || ext === "xlsm") && dados.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])))) return { nome: f.name, mime: FOLHAS[ext], dados };
  const t = tipoFicheiro(dados);
  if ("erro" in t) return t;
  // A extensão tem de dizer o mesmo que o conteúdo, para o ficheiro abrir bem no SharePoint.
  const certa = { "application/pdf": /^pdf$/, "image/jpeg": /^jpe?g$/, "image/png": /^png$/, "image/webp": /^webp$/ }[t.mime];
  return certa?.test(ext) ? { nome: f.name, mime: t.mime, dados } : { erro: "A extensão do ficheiro não corresponde ao conteúdo." };
}

/** Ficheiros aceites nos documentos de obras, empresas e trabalhadores: PDF, imagem, Word ou Excel. */
export function tipoFicheiroQas(buf: Buffer, nome: string): { mime: string; legivel: "pdf" | "imagem" | null } | { erro: string } {
  const office = nome.toLowerCase().match(/\.(docx|xlsx)$/)?.[1];
  if (office && buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    return { mime: `application/vnd.openxmlformats-officedocument.${office === "docx" ? "wordprocessingml.document" : "spreadsheetml.sheet"}`, legivel: null };
  }
  const t = tipoFicheiro(buf);
  if ("erro" in t) return { erro: "Formato não suportado. Use PDF, JPG, PNG, WEBP, Word (.docx) ou Excel (.xlsx)." };
  // A extensão tem de dizer o mesmo que o conteúdo, para o ficheiro abrir bem no SharePoint.
  const ext = { "application/pdf": /\.pdf$/i, "image/jpeg": /\.jpe?g$/i, "image/png": /\.png$/i, "image/webp": /\.webp$/i }[t.mime];
  if (!ext?.test(nome)) return { erro: "A extensão do ficheiro não corresponde ao conteúdo." };
  return { mime: t.mime, legivel: t.tipo };
}
