import Link from "next/link";
import { ESTADOS_ENCOMENDA } from "@/lib/compras";

const COR: Record<string, string> = {
  rascunho: "bg-surface-100 text-muted border border-line-strong",
  enviada: "bg-warning-tint text-warning",
  parcial: "bg-warning-tint text-warning",
  entregue: "bg-positive-tint text-positive",
  faturada: "bg-brand-tint text-ink",
  anulada: "bg-negative-tint text-negative line-through",
};

export function EstadoEncomenda({ estado }: { estado: string }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${COR[estado] ?? ""}`}>{ESTADOS_ENCOMENDA[estado] ?? estado}</span>;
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
