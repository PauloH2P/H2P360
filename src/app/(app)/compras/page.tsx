import { exigir } from "@/lib/auth";
import { listarMapas } from "@/lib/dados/mapas";
import { listaObras } from "@/lib/dados/compras";
import { Cabecalho, lerId, lerTexto } from "@/components/Campos";
import { ESTADOS_FILTRO_MAPA, FiltroMapas } from "@/components/FiltroMapas";
import { TabelaMapas } from "@/components/TabelaMapas";

/** FINANCEIRO > Compras: o antigo ficheiro COMPRAS. Cada mapa comparativo criado aparece aqui, com o valor adjudicado. */
export default async function ComprasPage({ searchParams }: PageProps<"/compras">) {
  await exigir("mapas", "ver");
  const sp = await searchParams;
  const q = lerTexto(sp.q);
  const obra = lerId(sp.obra);
  const estado = typeof sp.estado === "string" && sp.estado in ESTADOS_FILTRO_MAPA ? sp.estado : undefined;
  const [mapas, obras] = await Promise.all([listarMapas({ obraId: obra, estado, q: q || undefined }), listaObras()]);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Compras" />
      <FiltroMapas base="/compras" obras={obras} obra={obra} estado={estado} q={q} />
      <TabelaMapas mapas={mapas} compras />
      <p className="text-xs text-muted">Diferenças positivas são poupança face ao seco e ao objetivo. Os totais das diferenças contam só os mapas adjudicados.</p>
    </div>
  );
}
