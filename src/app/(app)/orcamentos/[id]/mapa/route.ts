import { z } from "zod";
import { getSessao } from "@/lib/auth";
import { obterOrcamento } from "@/lib/dados/comercial";
import { mensagemErro } from "@/lib/dados/erros";
import { type RespostaMapa, preencherMapa } from "@/lib/dados/mapa-orcamento";
import { podeTodos } from "@/lib/permissoes";
import { dentroDoLimite } from "@/lib/seguranca/limites";

// Lê o mapa de quantidades de 01_ConsultasClientes e preenche a Orç_SECOS do Excel de 02_Processo. A origem é validada em src/proxy.ts.

export const maxDuration = 120;
const resposta = (d: RespostaMapa, status = 200) => Response.json(d, { status });

export async function POST(req: Request, { params }: RouteContext<"/orcamentos/[id]/mapa">) {
  const s = await getSessao();
  if (!s || !(podeTodos(s, "comercial", "criar") || podeTodos(s, "comercial", "editar"))) return resposta({ erro: "Sem permissão." }, 403);
  const v = z.object({ ficheiros: z.array(z.string().min(1).max(400)).max(2) }).safeParse(await req.json().catch(() => null));
  if (!v.success) return resposta({ erro: "Pedido inválido." }, 400);
  if (!(await dentroDoLimite(`mapa:${s.colaborador.id}`, 30, 3600))) return resposta({ erro: "Demasiados mapas na última hora. Tente mais tarde." }, 429);
  try {
    const o = await obterOrcamento((await params).id);
    if (!o) return resposta({ erro: "Orçamento não encontrado." }, 404);
    return resposta(await preencherMapa(o.numero, v.data.ficheiros));
  } catch (e) { return resposta({ erro: mensagemErro(e, "O mapa não foi copiado.") }, 400); }
}
