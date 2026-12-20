import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarEncomendas } from "@/lib/dados/compras";
import { ESTADOS_ENCOMENDA, numeroEncomenda } from "@/lib/compras";

const data = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const id = (v: string | null) => (v && /^[0-9a-f-]{36}$/.test(v) ? v : undefined);
// CSV para Excel pt-PT: separador ";", vírgula decimal, BOM UTF-8. Evita fórmulas (=, +, -, @) no início das células.
const cel = (v: unknown) => {
  let t = v === null || v === undefined ? "" : typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v);
  if (/^[=+\-@\t\r]/.test(t) && typeof v !== "number") t = "'" + t;
  return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export async function GET(req: Request) {
  const s = await exigir("encomendas", "exportar", "proprio");
  const p = new URL(req.url).searchParams;
  const estado = p.get("estado");
  const lista = await listarEncomendas({
    obraId: id(p.get("obra")), fornecedorId: id(p.get("fornecedor")), de: data(p.get("de")), ate: data(p.get("ate")),
    aZero: p.get("zero") === "1",
    estado: estado && (estado in ESTADOS_ENCOMENDA || estado === "abertas") ? estado : undefined,
    criadoPor: podeTodos(s, "encomendas", "ver") ? undefined : s.colaborador.id,
  });
  const linhas = [
    ["N.º", "Data", "Obra", "Fornecedor", "Estado", "Total", "Recebido", "Faturado", "Criada por"],
    ...lista.map((e) => [numeroEncomenda(e.ano, e.numero), String(e.data).slice(0, 10), e.obra?.codigo, e.fornecedor.nome,
      ESTADOS_ENCOMENDA[e.estado] ?? e.estado, e.total, e.recebido, e.faturado, e.autor]),
  ];
  const csv = "\uFEFF" + linhas.map((l) => l.map(cel).join(";")).join("\r\n");
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="encomendas-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
