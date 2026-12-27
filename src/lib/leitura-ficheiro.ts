import "server-only";
import { lerCsv } from "@/lib/documentos";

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
