import { exigir } from "@/lib/auth";
import { linhasMapa, obterMapa } from "@/lib/dados/mapas";
import { modeloMapa, respostaExcel } from "@/lib/modelos-excel";

/** Excel com os artigos do mapa, para o fornecedor preencher os preços e se largar depois em "Proposta de fornecedor". */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await exigir("mapas", "editar");
  const { id } = await params;
  const m = await obterMapa(id);
  if (!m) return new Response("Mapa não encontrado.", { status: 404 });
  return respostaExcel(await modeloMapa(await linhasMapa(id)), `Proposta_${m.obra}_${m.familia}`);
}
