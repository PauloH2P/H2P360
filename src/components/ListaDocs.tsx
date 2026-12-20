import Link from "next/link";
import { euro } from "@/lib/compras";
import { numeroDoc } from "@/lib/documentos";
import { dataPt } from "@/lib/tipos";
import { EstadoDoc } from "@/components/Compras";

type Item = {
  id: string; numero: number; serie: string; tipo_codigo: string | null; tipo_nome: string; data: string; estado: string;
  obra_codigo?: string; entidade?: string | null; total_liquido: number; pendentes?: number;
};

/** Lista compacta de documentos (fichas de obra, fornecedor, custos). */
export function ListaDocs({ docs, vazio, mostrar = "entidade" }: { docs: Item[]; vazio: string; mostrar?: "entidade" | "obra" }) {
  if (!docs.length) return <p className="text-sm text-muted">{vazio}</p>;
  return (
    <div>
      {docs.map((d) => (
        <Link key={d.id} href={`/documentos-emitidos/${d.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 text-sm last:border-0 hover:bg-brand-tint/40">
          <span>
            <span className="font-mono font-semibold">{numeroDoc(d.tipo_codigo, d.serie, d.numero)}</span> · {dataPt(d.data)} · {d.tipo_nome}
            {mostrar === "entidade" ? d.entidade && <> · {d.entidade}</> : d.obra_codigo && <> · {d.obra_codigo}</>}
          </span>
          <span className="flex items-center gap-2">
            {!!d.pendentes && d.estado === "fechado" && <span className="rounded-full bg-warning-tint px-2 py-0.5 text-xs text-warning">{d.pendentes} linha(s) pendente(s)</span>}
            <EstadoDoc estado={d.estado} /><span className="tabular-nums">{euro(d.total_liquido)}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}
