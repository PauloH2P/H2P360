import { getSessao } from "@/lib/auth";
import { modeloDocumento, respostaExcel } from "@/lib/modelos-excel";
import { pode } from "@/lib/permissoes";

/** Excel vazio com as colunas que "Importar linhas XLS" e a zona de largar ficheiros reconhecem. */
export async function GET() {
  const s = await getSessao();
  if (!pode(s, "encomendas", "criar") && !pode(s, "requisicoes", "criar")) return new Response("Sem permissão.", { status: 403 });
  return respostaExcel(await modeloDocumento(), "Modelo_linhas_documento");
}
