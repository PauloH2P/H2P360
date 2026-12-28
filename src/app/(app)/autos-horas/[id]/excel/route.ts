import { exigir } from "@/lib/auth";
import { nomeExcelAuto } from "@/lib/autos-horas";
import { autoParaExcel, obterAuto } from "@/lib/dados/autos-horas";
import { excelAuto } from "@/lib/excel-auto";
import { respostaExcel } from "@/lib/modelos-excel";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await exigir("autos_horas", "ver");
  const { id } = await params;
  if (!(await obterAuto(id))) return new Response("Auto não encontrado.", { status: 404 });
  const a = await autoParaExcel(id);
  return respostaExcel(await excelAuto(a), nomeExcelAuto(a));
}
