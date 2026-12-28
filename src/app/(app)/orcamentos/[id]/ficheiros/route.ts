import { z } from "zod";
import { getSessao } from "@/lib/auth";
import { obterOrcamento } from "@/lib/dados/comercial";
import { ErroApp, mensagemErro } from "@/lib/dados/erros";
import { procurarPastas } from "@/lib/dados/pastas";
import { abrirEnvio, enviarParte } from "@/lib/dados/sharepoint";
import { BYTES_PARTE, MAX_BYTES_FICHEIRO, PASTA_CONSULTA } from "@/lib/pedido-orcamento";
import { podeTodos } from "@/lib/permissoes";
import { nomeSeguro } from "@/lib/qas";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { caminhoNaBiblioteca } from "@/lib/sharepoint";

// Email e anexos de um pedido → 01_ConsultasClientes, na pasta do orçamento. Vão em partes, porque o Vercel recusa pedidos acima de 4,5 MB:
// POST abre o envio e devolve o endereço temporário do SharePoint; cada PUT passa uma parte. A origem é validada em src/proxy.ts.

type Ctx = RouteContext<"/orcamentos/[id]/ficheiros">;
const erro = (e: unknown, status = 400) => Response.json({ erro: typeof e === "string" ? e : mensagemErro(e, "O ficheiro não foi guardado.") }, { status });
const permitido = async () => { const s = await getSessao(); return podeTodos(s, "comercial", "criar") || podeTodos(s, "comercial", "editar") ? s : null; };

export async function POST(req: Request, { params }: Ctx) {
  const s = await permitido();
  if (!s) return erro("Sem permissão.", 403);
  const v = z.object({ nome: z.string().min(1).max(400), bytes: z.number().int().min(1).max(MAX_BYTES_FICHEIRO) }).safeParse(await req.json().catch(() => null));
  if (!v.success) return erro("Ficheiro vazio ou com mais de 500 MB.");
  if (!(await dentroDoLimite(`envio:${s.colaborador.id}`, 300, 3600))) return erro("Demasiados ficheiros na última hora. Tente mais tarde.", 429);
  try {
    const o = await obterOrcamento((await params).id);
    if (!o) throw new ErroApp("Orçamento não encontrado.");
    const pastas = await procurarPastas("pasta_orcamentos", o.numero);
    if (!pastas.length) throw new ErroApp(`A pasta de ${o.numero} ainda não existe no SharePoint.`);
    if (pastas.length > 1) throw new ErroApp(`Há mais de uma pasta para ${o.numero} no SharePoint.`);
    return Response.json({ url: await abrirEnvio(`${caminhoNaBiblioteca(pastas[0].link)}/${PASTA_CONSULTA}/${nomeSeguro(v.data.nome)}`) });
  } catch (e) { return erro(e); }
}

export async function PUT(req: Request) {
  if (!(await permitido())) return erro("Sem permissão.", 403);
  const url = req.headers.get("x-envio") ?? "", intervalo = req.headers.get("x-intervalo") ?? "";
  if (!/^bytes \d+-\d+\/\d+$/.test(intervalo)) return erro("Envio inválido.");
  const dados = await req.arrayBuffer();
  if (!dados.byteLength || dados.byteLength > BYTES_PARTE) return erro("Envio inválido.");
  try {
    await enviarParte(url, intervalo, dados);
    return Response.json({ ok: true });
  } catch (e) { return erro(e, 502); }
}
