import Link from "next/link";
import { ESTADOS_DOC } from "@/lib/documentos";

const COR: Record<string, string> = {
  aberto: "bg-warning-tint text-warning",
  fechado: "bg-positive-tint text-positive",
  anulado: "bg-negative-tint text-negative line-through",
};

/** Estado de um documento (aberto, fechado, anulado). */
export function EstadoDoc({ estado }: { estado: string }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${COR[estado] ?? ""}`}>{ESTADOS_DOC[estado as keyof typeof ESTADOS_DOC] ?? estado}</span>;
}

export function Pilulas({ alertas }: { alertas: { texto: string; nivel: "aviso" | "urgente" }[] }) {
  if (!alertas.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {alertas.map((a) => (
        <span key={a.texto} className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.nivel === "urgente" ? "bg-negative-tint text-negative" : "bg-warning-tint text-warning"}`}>{a.texto}</span>
      ))}
    </span>
  );
}

/** Chip de filtro (link). */
export function Chip({ href, ativo, children }: { href: string; ativo: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className={`rounded-full px-3 py-1 text-sm ${ativo ? "bg-brand text-ink font-semibold" : "bg-surface-200 border border-line-strong"}`}>{children}</Link>
  );
}
