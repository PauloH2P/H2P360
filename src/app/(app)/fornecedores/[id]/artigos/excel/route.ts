import type { NextRequest } from "next/server";
import { exigir } from "@/lib/auth";
import { obterFornecedor } from "@/lib/dados/compras";
import { listarPrecosFornecedor, todosArtigos } from "@/lib/dados/precos";
import { excelFornecedor, respostaExcel } from "@/lib/modelos-excel";

/** Artigos com preço do fornecedor; com ?todos=1 vão também os outros artigos ativos (os das famílias dele, se as tiver), para preencher. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await exigir("fornecedores", "ver");
  const { id } = await params;
  const f = await obterFornecedor(id);
  if (!f) return new Response("Fornecedor não encontrado.", { status: 404 });
  const precos = await listarPrecosFornecedor(id);
  let linhas: Parameters<typeof excelFornecedor>[0] = precos;
  if (req.nextUrl.searchParams.get("todos") === "1") {
    const dele = new Map(precos.map((p) => [p.referencia, p]));
    linhas = (await todosArtigos()).flatMap((a) => {
      const p = dele.get(a.referencia);
      return p ? [p] : a.ativo && (!f.familias.length || (a.familia_codigo && f.familias.includes(a.familia_codigo))) ? [{ referencia: a.referencia, designacao: a.designacao, familia_codigo: a.familia_codigo, unidade: a.unidade }] : [];
    });
  }
  return respostaExcel(await excelFornecedor(linhas), `Artigos_${f.nome}`);
}
