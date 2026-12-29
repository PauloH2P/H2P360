import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarMapas } from "@/lib/dados/mapas";
import { listaObras } from "@/lib/dados/compras";
import { Cabecalho, lerId, lerTexto } from "@/components/Campos";
import { ESTADOS_FILTRO_MAPA, FiltroMapas } from "@/components/FiltroMapas";
import { TabelaMapas } from "@/components/TabelaMapas";

/** PRODUÇÃO > Mapa Comparativo: um mapa por família de cada obra. */
export default async function MapasPage({ searchParams }: PageProps<"/mapas">) {
  const s = await exigir("mapas", "ver");
  const sp = await searchParams;
  const q = lerTexto(sp.q);
  const obra = lerId(sp.obra);
  const estado = typeof sp.estado === "string" && sp.estado in ESTADOS_FILTRO_MAPA ? sp.estado : undefined;
  const [mapas, obras] = await Promise.all([listarMapas({ obraId: obra, estado, q: q || undefined }), listaObras()]);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Mapa Comparativo">{podeTodos(s, "mapas", "criar") && <Link href={`/mapas/novo${obra ? `?obra=${obra}` : ""}`} className="btn">+ Importar orçamento</Link>}</Cabecalho>
      <FiltroMapas base="/mapas" obras={obras} obra={obra} estado={estado} q={q} />
      <TabelaMapas mapas={mapas} eliminar={podeTodos(s, "mapas", "anular")} />
    </div>
  );
}
