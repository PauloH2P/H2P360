import { getSessao } from "@/lib/auth";
import { mensagemErro } from "@/lib/dados/erros";
import { donosParaReconhecer, tiposDocumento, type Entidade } from "@/lib/dados/documentos";
import { encontrarEntidade } from "@/lib/documentos";
import { tipoFicheiroQas } from "@/lib/leitura-ficheiro";
import { leituraConfigurada, lerDocumentoQasIA } from "@/lib/leitura-ia";
import { pode, podeTodos } from "@/lib/permissoes";
import { MAX_BYTES_QAS, acharPorNome, type DadoFicha } from "@/lib/qas";
import { compararFicha } from "@/lib/ficha-lida";
import { obterColaborador, podeAlterarFicha } from "@/lib/dados/colaboradores";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { registarEvento } from "@/lib/seguranca/registo";

export type RespostaLeitura = { erro: string } | {
  entidade: Entidade | null; entidade_id: string | null; tipo_codigo: string | null; lido_de: string | null;
  descricao: string | null; data_emissao: string | null; data_validade: string | null; avisos: string[];
  /** Dados para a ficha do trabalhador reconhecido, só para quem a pode alterar. */
  ficha: DadoFicha[];
};

const dataIso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const nif = (v: string | null) => { const n = v?.replace(/\D/g, "").slice(-9); return n?.length === 9 ? n : null; };
const falha = (erro: string, status = 200) => Response.json({ erro } satisfies RespostaLeitura, { status });

/** Lê um ficheiro com a API do Claude e devolve o que encontrou, para confirmar no ecrã. Não grava nada.
 *  É uma rota e não uma ação para o browser poder ler vários ao mesmo tempo. A origem do pedido é validada em src/proxy.ts. */
export async function POST(req: Request) {
  const s = await getSessao();
  const todos = podeTodos(s, "qas", "criar");
  if (!todos && !pode(s, "qas", "criar", s.colaborador.id)) return falha("Sem permissão para juntar documentos.", 403);
  const f = (await req.formData().catch(() => null))?.get("ficheiro");
  if (!(f instanceof File) || !f.size) return falha("Ficheiro em falta.");
  if (f.size > MAX_BYTES_QAS) return falha("O ficheiro tem mais de 4 MB.");
  const dados = Buffer.from(await f.arrayBuffer());
  const t = tipoFicheiroQas(dados, f.name);
  if ("erro" in t) return falha(t.erro);
  if (!t.legivel) return falha("Word e Excel não são lidos: preencha à mão.");
  if (!(await leituraConfigurada())) return falha("A leitura automática não está configurada.");
  if (!(await dentroDoLimite(`leitura-qas:${s.colaborador.id}`, 100, 3600))) {
    await registarEvento("limite_excedido", "aviso", { colaboradorId: s.colaborador.id, detalhe: { acao: "leitura-qas" } });
    return falha("Já leu muitos ficheiros na última hora. Preencha à mão ou tente mais tarde.");
  }
  try {
    const tipos = await tiposDocumento();
    const l = await lerDocumentoQasIA({ tipo: t.legivel, mime: t.mime, dados, nome: f.name.slice(0, 120) }, tipos);
    await registarEvento("leitura_documento", "info", { colaboradorId: s.colaborador.id, detalhe: { origem: "qas", tipo: t.legivel, bytes: f.size } }).catch(() => {});
    const tipo = tipos.find((x) => x.codigo === l.tipo_codigo) ?? null;
    const ent: Entidade | null = tipo?.aplica_a ?? (l.de_quem === "empresa" ? "subempreiteiro" : l.de_quem);
    const lido = ent === "trabalhador" ? l.trabalhador_nome : ent === "subempreiteiro" ? l.empresa_nome : ent === "obra" ? l.obra : null;
    // Quem só pode juntar os seus documentos não recebe pistas sobre outras pessoas ou empresas.
    let achado: { id: string } | null = null;
    if (todos && ent) {
      const lista = (await donosParaReconhecer()).filter((d) => d.entidade === ent);
      if (ent === "obra") {
        const cod = l.obra?.toUpperCase().match(/\b[A-Z]{2}\s?-?\d{3,5}(\.\d{1,2})?\b/)?.[0].replace(/[\s-]/g, "");
        achado = lista.find((o) => cod && o.codigo === cod) ?? acharPorNome(lista, l.obra);
      } else if (ent === "trabalhador") {
        const n = nif(l.trabalhador_nif);
        achado = (n && lista.find((p) => p.nif === n)) || acharPorNome(lista, l.trabalhador_nome);
      } else achado = encontrarEntidade(lista, l.empresa_nome, l.empresa_nif);
    }
    let ficha: DadoFicha[] = [];
    if (ent === "trabalhador" && achado && l.ficha.length) {
      const c = await obterColaborador(achado.id);
      const pode = c && podeAlterarFicha(s, c);
      if (pode) ficha = compararFicha(l.ficha.filter((x) => x.campo !== "iban" || pode === "tudo"), c);
    }
    return Response.json({
      entidade: ent, entidade_id: achado?.id ?? null, tipo_codigo: tipo?.codigo ?? null, lido_de: lido?.slice(0, 200) ?? null,
      descricao: l.descricao?.trim().slice(0, 300) || null, data_emissao: dataIso(l.data_emissao), data_validade: dataIso(l.data_validade),
      avisos: l.avisos.slice(0, 5).map((a) => a.slice(0, 300)), ficha,
    } satisfies RespostaLeitura);
  } catch (e) {
    return falha(mensagemErro(e, "A leitura automática falhou. Preencha à mão ou tente outra vez."));
  }
}
