import { exigir } from "@/lib/auth";
import { todosArtigos } from "@/lib/dados/precos";
import { excelArtigos, respostaExcel } from "@/lib/modelos-excel";

/** Lista geral de artigos (todos, também os inativos), para alterar no Excel e voltar a carregar. */
export async function GET() {
  await exigir("artigos", "ver");
  return respostaExcel(await excelArtigos(await todosArtigos()), "Artigos_H2P");
}
