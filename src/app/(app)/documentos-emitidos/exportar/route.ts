import { getSessao } from "@/lib/auth";
import { podeAlgumDoc } from "@/lib/permissoes";
import { listarDocs } from "@/lib/dados/docs";
import { ESTADOS_DOC, eNatureza, numeroDoc } from "@/lib/documentos";

const data = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const id = (v: string | null) => (v && /^[0-9a-f-]{36}$/.test(v) ? v : undefined);
// CSV para Excel pt-PT: separador ";", vírgula decimal, BOM UTF-8. Evita fórmulas (=, +, -, @) no início das células.
const cel = (v: unknown) => {
  let t = v === null || v === undefined ? "" : typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v);
  if (/^[=+\-@\t\r]/.test(t) && typeof v !== "number") t = "'" + t;
  return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export async function GET(req: Request) {
  const s = await getSessao();
  if (!podeAlgumDoc(s, "exportar")) return new Response("Sem permissão.", { status: 403 });
  const p = new URL(req.url).searchParams;
  const estado = p.get("estado");
  const natureza = p.get("natureza");
  const lista = await listarDocs(s, {
    acao: "exportar",
    natureza: eNatureza(natureza) ? natureza : undefined, tipoId: id(p.get("tipo")), obraId: id(p.get("obra")), de: data(p.get("de")), ate: data(p.get("ate")),
    estado: estado && estado in ESTADOS_DOC ? estado : undefined, q: p.get("q")?.slice(0, 100) || undefined, limite: 5000,
  });
  const linhas = [
    ["N.º", "Data", "Documento", "Obra", "Entidade", "Estado", "Total líquido", "IVA", "Total", "Criado por"],
    ...lista.map((d) => [numeroDoc(d.tipo_codigo, d.serie, d.numero), String(d.data).slice(0, 10), d.tipo_nome, d.obra_codigo, d.entidade,
      ESTADOS_DOC[d.estado as keyof typeof ESTADOS_DOC] ?? d.estado, d.total_liquido, d.total_iva, d.total_liquido + d.total_iva, d.autor]),
  ];
  const csv = "\uFEFF" + linhas.map((l) => l.map(cel).join(";")).join("\r\n");
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="documentos-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
