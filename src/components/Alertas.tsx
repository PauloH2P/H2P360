import type { Alerta } from "@/lib/frota";

export function Alertas({ alertas }: { alertas: Alerta[] }) {
  if (!alertas.length) return <span className="text-xs text-positive">Em dia</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {alertas.map((a) => (
        <span
          key={a.tipo}
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.nivel === "urgente" ? "bg-negative-tint text-negative" : "bg-warning-tint text-warning"}`}
        >
          {a.texto}
        </span>
      ))}
    </div>
  );
}
