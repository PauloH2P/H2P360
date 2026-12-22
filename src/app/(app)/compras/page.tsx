import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listarMapas } from "@/lib/dados/mapas";
import { listarHistorico } from "@/lib/dados/compras-historico";
import { pode } from "@/lib/permissoes";
import { listaObras } from "@/lib/dados/compras";
import { Cabecalho, lerId, lerTexto } from "@/components/Campos";
import { ESTADOS_FILTRO_MAPA, FiltroMapas } from "@/components/FiltroMapas";
import { TabelaMapas } from "@/components/TabelaMapas";

/** FINANCEIRO > Compras: o antigo ficheiro COMPRAS. Cada mapa comparativo criado aparece aqui, com o valor adjudicado. */
export default async function ComprasPage({ searchParams }: PageProps<"/compras">) {
  const s = await exigir("mapas", "ver");
  const sp = await searchParams;
  const q = lerTexto(sp.q);
  const obra = lerId(sp.obra);
  const estado = typeof sp.estado === "string" && sp.estado in ESTADOS_FILTRO_MAPA ? sp.estado : undefined;
  const f = { obraId: obra, estado, q: q || undefined };
  const [mapas, historico, obras] = await Promise.all([listarMapas(f), listarHistorico(f), listaObras()]);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Compras">{pode(s, "utilizadores", "gerir") && <Link href="/compras/importar" className="btn-sec">Importar histórico</Link>}</Cabecalho>
      <FiltroMapas base="/compras" obras={obras} obra={obra} estado={estado} q={q} />
      <TabelaMapas mapas={[...mapas, ...historico]} compras />
      <p className="text-xs text-muted">Diferenças positivas são poupança face ao seco e ao objetivo. Os totais das diferenças contam só o que está adjudicado. As linhas &quot;histórico&quot; vêm do ficheiro COMPRAS; as riscadas estão anuladas e não contam.</p>
    </div>
  );
}
