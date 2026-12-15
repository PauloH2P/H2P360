import type { Alerta } from "@/lib/frota";

export function Alertas({ alertas }: { alertas: Alerta[] }) {
  if (!alertas.length) return <span className="text-xs text-green-700">Em dia</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {alertas.map((a) => (
        <span
          key={a.tipo}
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.nivel === "urgente" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}
        >
          {a.texto}
        </span>
      ))}
    </div>
  );
}
