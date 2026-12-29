"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigir, getSessao } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { ErroApp, mensagemErro } from "@/lib/dados/erros";
import { adjudicarBD, atualizarOrcamentoBD, criarOrcamentoBD, criarPropostaBD, guardarVersaoBD, novaVersaoBD, obterOrcamento, receberPropostaBD } from "@/lib/dados/comercial";
import {
  adjudicarMapaBD, anularAdjudicacaoBD, apagarMapaBD, atualizarMapaBD, criarMapasBD, encomendarMapaBD, guardarLinkPropostaBD, guardarPrecosBD, linhasMapa, pedirPropostasBD, propostasMapa, retirarPropostaBD,
} from "@/lib/dados/mapas";
import { procurarRepetidos } from "@/lib/dados/mapa-orcamento";
import { arquivarProposta, atualizarExcelMapas } from "@/lib/dados/excel-obra";
import { atualizarBobineBD, criarBobineBD, devolverBobineBD, transferirBobineBD } from "@/lib/dados/bobines";
import { guardarPastaObraBD, obterObra, podeNaObra } from "@/lib/dados/obras";
import { copiarPastaModelo, darNomeAoProcesso, guardarTexto, listarPastas, prepararPastaObra, prepararPastaOrcamento, type PastaPreparada } from "@/lib/dados/sharepoint";
import { identificarBD } from "@/lib/dados/qr";
import { ESTADOS_ORCAMENTO, MAX_LINHAS_MAPA, TIPOS_DOC_BOBINE, TIPOS_MAPA, lerCodigoQr, lerLinhasMapa } from "@/lib/fluxo";
import { lerComprasHistorico } from "@/lib/compras-historico";
import { importarHistoricoBD } from "@/lib/dados/compras-historico";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { FICHEIRO_RESUMO, PASTA_CONSULTA, nomePastaOrcamento, resumoPedido, type DadosResumo } from "@/lib/pedido-orcamento";
import { pastaOpc } from "@/lib/sharepoint";
import { MAX_BYTES_XLS, encontrarEntidade, lerLinhasXls } from "@/lib/documentos";
import { ficheiroDeLeitura, folhaTexto, lerFolha, tipoFicheiro } from "@/lib/leitura-ficheiro";
import { leituraConfigurada, lerPropostaIA } from "@/lib/leitura-ia";
import { casarPrecos } from "@/lib/propostas";
import { dataOpc, decimalOpc, emailOpc, enumDe, lerForm, textoObrig, textoOpc, uuid, uuidOpc } from "@/lib/validacao";
import type { Resultado } from "./acoes";

async function limite(colaboradorId: string): Promise<Resultado | null> {
  if (await dentroDoLimite(`escrita:${colaboradorId}`, 60, 60)) return null;
  await registarEvento("limite_excedido", "aviso", { colaboradorId, detalhe: { acao: "escrita" } });
  return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
}

/** Limite de escrita, validação, execução e atualização das páginas. */
async function correr<S extends z.ZodType>(quem: string, esquema: S, fd: FormData, fn: (d: z.infer<S>) => Promise<string>, ...caminhos: string[]): Promise<Resultado> {
  const lim = await limite(quem);
  if (lim) return lim;
  const v = lerForm(esquema, fd);
  if (!v.ok) return { erro: v.erro };
  let ok: string;
  try {
    ok = await fn(v.dados);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  for (const c of caminhos) revalidatePath(c, "layout");
  return { ok };
}

const valor = decimalOpc(0, 100_000_000, 2, "Valor");
const data = dataOpc.refine((d) => d !== null, "Indique a data.").transform((d) => d!);
const link = z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.url({ protocol: /^https$/, error: "O link tem de começar por https://" }).max(2000).nullable());
const vazio = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const familiaOpc = z.preprocess(vazio, z.string().regex(/^[A-Z0-9][A-Z0-9_.-]{0,19}$/, "Família inválida.").nullable());

// ---------- Orçamentos ----------

const camposOrcamento = {
  numero: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : v), z.string().regex(/^[A-Z0-9][A-Z0-9._/-]{1,29}$/, "Número do orçamento inválido (ex.: H2P1241).")),
  nome: textoObrig(200, "Indique o nome da empreitada."),
  cliente_id: z.preprocess(vazio, z.guid("Escolha quem pediu o orçamento.")),
  pedido_por: textoOpc(100), data_pedido: data, data_limite: dataOpc, responsavel_id: uuidOpc, pasta_sharepoint: pastaOpc, notas: textoOpc(4000),
  local_obra: textoOpc(300), tipo_obra: textoOpc(100), contacto_email: emailOpc, contacto_telefone: textoOpc(40),
};

export type OrcamentoCriado = { erro: string } | { repetidos: string[] } | { id: string; pasta: string | null; aviso: string | null; parecidos: string[] };

/** Copia o modelo, dá o nome ao Excel do processo e escreve o resumo. Uma falha aqui é um aviso: o orçamento já existe. */
async function encherPastaOrcamento(p: Awaited<ReturnType<typeof prepararPastaOrcamento>>, d: DadosResumo): Promise<string | null> {
  try {
    if (!(await copiarPastaModelo(p))) return "O SharePoint ainda está a copiar a pasta. O Resumo do Pedido não foi criado.";
  } catch (e) {
    console.error("[sharepoint] pasta do orçamento não criada:", e instanceof Error ? e.message : "erro");
    return "A pasta não foi criada no SharePoint. Pode criá-la mais tarde, no link «pasta» da ficha do orçamento.";
  }
  const r = await Promise.allSettled([darNomeAoProcesso(p), guardarTexto(`${p.caminho}/${PASTA_CONSULTA}/${FICHEIRO_RESUMO}`, resumoPedido(d))]);
  const falhou = [r[0].status === "rejected" && "dar o nome ao Excel de 02_Processo", r[1].status === "rejected" && "criar o Resumo do Pedido"].filter(Boolean);
  return falhou.length ? `A pasta foi criada, mas não consegui ${falhou.join(" nem ")}.` : null;
}

/** Cria o orçamento e, se pedido, a pasta no SharePoint. Os ficheiros seguem depois, por partes (orcamentos/[id]/ficheiros). */
export async function criarOrcamento(fd: FormData): Promise<OrcamentoCriado> {
  const s = await exigir("comercial", "criar");
  const lim = await limite(s.colaborador.id);
  if (lim) return { erro: lim.erro! };
  const v = lerForm(z.object({
    ...camposOrcamento, cliente_id: uuidOpc, cliente_novo: textoOpc(200), criar_pasta: z.preprocess((x) => x === "sim", z.boolean()), repetir: z.preprocess((x) => x === "sim", z.boolean()),
  }), fd);
  if (!v.ok) return { erro: v.erro };
  const { cliente_novo, criar_pasta, repetir, ...d } = v.dados;
  if (cliente_novo && !podeTodos(s, "empresas", "criar")) return { erro: "Não tem permissão para criar clientes. Escolha um da lista." };
  if (!cliente_novo && !d.cliente_id) return { erro: "Escolha quem pediu o orçamento." };
  try {
    const { iguais, parecidos } = await procurarRepetidos(d.numero, d.nome);
    if (iguais.length && !repetir) return { repetidos: iguais };
    const responsavel = d.responsavel_id ? (await listaColaboradores()).find((c) => c.id === d.responsavel_id)?.nome ?? null : null;
    const pasta = criar_pasta ? await prepararPastaOrcamento(d.numero, nomePastaOrcamento(d.numero, d.nome, responsavel)) : null;
    const id = await criarOrcamentoBD(pasta ? { ...d, pasta_sharepoint: null } : d, cliente_novo, s.colaborador.id);
    const aviso = pasta ? await encherPastaOrcamento(pasta, { ...d, cliente: (await obterOrcamento(id))!.cliente }) : null;
    revalidatePath("/orcamentos", "layout");
    return { id, pasta: pasta?.nome ?? null, aviso, parecidos: [...iguais, ...parecidos] };
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "orçamento com esse número") };
  }
}

/** Cria a pasta de um orçamento que ainda não a tem. */
export async function criarPastaOrcamento(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("comercial", "editar");
  let destino = "";
  const r = await correr(s.colaborador.id, z.object({ id: uuid }), fd, async ({ id }) => {
    const o = await obterOrcamento(id);
    if (!o) throw new ErroApp("Orçamento não encontrado.");
    destino = `/orcamentos/${id}`;
    const aviso = await encherPastaOrcamento(await prepararPastaOrcamento(o.numero, nomePastaOrcamento(o.numero, o.nome, o.responsavel)), o);
    if (aviso) throw new ErroApp(aviso);
    return "Pasta criada.";
  }, "/orcamentos");
  if (r?.erro || !destino) return r;
  redirect(destino);
}

export async function guardarOrcamento(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("comercial", "editar");
  return correr(s.colaborador.id, z.object({ id: uuid, estado: enumDe(Object.keys(ESTADOS_ORCAMENTO)), ...camposOrcamento }), fd,
    async ({ id, estado, ...d }) => { await atualizarOrcamentoBD(id, d, estado); return "Orçamento guardado."; }, "/orcamentos");
}

export async function novaVersao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("comercial", "editar");
  return correr(s.colaborador.id, z.object({ id: uuid }), fd, async (d) => `Versão ${await novaVersaoBD(d.id, s.colaborador.id)} criada.`, "/orcamentos");
}

export async function guardarVersao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("comercial", "editar");
  return correr(s.colaborador.id, z.object({ id: uuid, versao_id: uuid, valor, seco: valor, data_envio: dataOpc, notas: textoOpc(2000) }), fd,
    async ({ id, versao_id, ...d }) => { await guardarVersaoBD(id, versao_id, d); return "Versão guardada."; }, "/orcamentos");
}

type AvisoPasta = "pendente" | "erro" | null;

/** Copia a pasta-modelo e guarda o link na obra. A obra já existe: uma falha aqui é um aviso, não um erro. */
async function copiarParaObra(obraId: string, pasta: PastaPreparada): Promise<AvisoPasta> {
  try {
    const pronta = await copiarPastaModelo(pasta);
    await guardarPastaObraBD(obraId, pasta.link);
    return pronta ? null : "pendente";
  } catch (e) {
    console.error("[sharepoint] pasta da obra não criada:", e instanceof Error ? e.message : "erro");
    return "erro";
  }
}

/** Subpastas de um local, para escolher onde fica a pasta da obra. */
export async function listarPastasObra(caminho: string): Promise<{ pastas?: string[]; erro?: string }> {
  const s = await getSessao();
  if (!pode(s, "obras", "criar") && !pode(s, "obras", "editar")) return { erro: "Sem permissão." };
  if (!(await dentroDoLimite(`pastas:${s.colaborador.id}`, 60, 60))) return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
  try {
    return { pastas: await listarPastas(caminho) };
  } catch (e) {
    return { erro: mensagemErro(e, "Não foi possível ler as pastas do SharePoint.") };
  }
}

/** Cria a pasta de uma obra já aberta (se falhou na adjudicação ou a obra não veio de um orçamento). */
export async function criarPastaObra(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("obras", "editar", "proprio");
  return correr(s.colaborador.id, z.object({ id: uuid, local_pasta: textoOpc(400) }), fd, async (d) => {
    const o = await obterObra(d.id);
    if (!o || !podeNaObra(s, o, "editar")) throw new ErroApp("Obra não encontrada.");
    const pasta = await prepararPastaObra(d.local_pasta, o.codigo, o.nome);
    const aviso = await copiarParaObra(o.id, pasta);
    if (aviso === "erro") throw new ErroApp("O SharePoint não conseguiu criar a pasta. Tente novamente.");
    return aviso ? "O SharePoint ainda está a copiar a pasta; fica pronta daqui a pouco." : "Pasta criada.";
  }, "/obras");
}

export async function adjudicarOrcamento(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("comercial", "aprovar");
  let obra = "";
  let aviso: AvisoPasta = null;
  const r = await correr(s.colaborador.id, z.object({
    id: uuid, versao_id: z.preprocess(vazio, z.guid("Escolha a versão adjudicada.")), data,
    codigo: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : v), z.string().regex(/^[A-Z]{2}[0-9]{3,5}(\.[0-9]{1,2})?$/, "Código da obra inválido (ex.: IE117).")),
    localidade: textoObrig(100, "Indique a localidade da obra."), diretor_obra_id: z.preprocess(vazio, z.guid("Escolha o diretor de obra.")),
    criar_pasta: z.preprocess((v) => v === "sim", z.boolean()), local_pasta: textoOpc(400),
  }), fd, async ({ id, criar_pasta, local_pasta, ...d }) => {
    // O que pode falhar na pasta (local, nome repetido, acessos) vê-se antes de abrir a obra.
    const o = criar_pasta && podeTodos(s, "obras", "criar") ? await obterOrcamento(id) : null;
    const pasta = o ? await prepararPastaObra(local_pasta, d.codigo, o.nome) : null;
    obra = await adjudicarBD(s, id, d);
    if (pasta) aviso = await copiarParaObra(obra, pasta);
    return "Obra aberta.";
  }, "/orcamentos", "/obras");
  if (r.erro) return { erro: r.erro.replace("registo com esse valor", "obra com esse código") };
  redirect(`/obras/${obra}${aviso ? `?pasta=${aviso}` : ""}`);
}

// ---------- Propostas de fornecedores ----------

export async function pedirProposta(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("propostas", "criar");
  return correr(s.colaborador.id, z.object({
    fornecedor_id: z.preprocess(vazio, z.guid("Escolha o fornecedor.")), orcamento_id: z.preprocess(vazio, z.guid("Escolha o orçamento.")), familia_codigo: familiaOpc, data_pedido: data,
  }), fd, async (d) => { await criarPropostaBD(d, s.colaborador.id); return "Pedido registado."; }, "/propostas", "/orcamentos");
}

export async function receberProposta(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("propostas", "editar");
  return correr(s.colaborador.id, z.object({ id: uuid, data_rececao: dataOpc, valor, link, notas: textoOpc(2000) }), fd,
    async ({ id, ...d }) => { await receberPropostaBD(id, d); return "Proposta guardada."; }, "/propostas", "/orcamentos");
}

// ---------- Mapas comparativos ----------

/** Mensagem de sucesso com o que falhou no SharePoint: a alteração já está gravada na app. */
async function comExcel(ok: string, ids: string[]): Promise<string> {
  const erro = await atualizarExcelMapas(ids);
  return erro ? `${ok} O Excel no SharePoint não foi atualizado: ${erro}` : ok;
}

/** Botão da ficha do mapa: cria ou volta a gravar o Excel, mesmo que alguém o tenha alterado à mão. */
export async function atualizarExcelMapa(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("mapas", "editar");
  return correr(s.colaborador.id, z.object({ id: uuid }), fd, async (d) => {
    const erro = await atualizarExcelMapas([d.id], true);
    if (erro) throw new ErroApp(erro);
    return "Excel atualizado no SharePoint.";
  }, "/mapas");
}

const objetivo = decimalOpc(0, 100, 2, "Objetivo").refine((v) => v !== null, "Indique a percentagem do objetivo.").transform((v) => v!);

export async function importarMapas(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("mapas", "criar");
  let obra = "";
  const r = await correr(s.colaborador.id, z.object({
    obra_id: z.preprocess(vazio, z.guid("Escolha a obra.")), tipo: enumDe(Object.keys(TIPOS_MAPA) as (keyof typeof TIPOS_MAPA)[]), objetivo_pct: objetivo, ficheiro: z.unknown(),
  }), fd, async (d) => {
    const linhas = await linhasDoOrcamento(d.ficheiro, d.tipo);
    // Se o SharePoint falhar, os mapas ficam criados e cada um mostra o motivo na sua página.
    await atualizarExcelMapas(await criarMapasBD(d.obra_id, d.tipo, d.objetivo_pct, linhas, s.colaborador.id));
    obra = d.obra_id;
    return "Mapas criados.";
  }, "/mapas", "/compras");
  if (r.erro) return r;
  redirect(`/mapas?obra=${obra}`);
}

async function folhasExcel(f: unknown): Promise<unknown[][][]> {
  const { ErroApp } = await import("@/lib/dados/erros");
  if (!(f instanceof File) || !f.size) throw new ErroApp("Escolha o ficheiro Excel.");
  if (f.size > MAX_BYTES_XLS) throw new ErroApp("O ficheiro tem mais de 5 MB.");
  if (!/\.xls[xm]$/i.test(f.name)) throw new ErroApp("Formato não suportado: use .xlsx ou .xlsm.");
  const buf = Buffer.from(await f.arrayBuffer());
  if (buf.readUInt32BE(0) !== 0x504b0304) throw new ErroApp("O ficheiro não é um Excel válido.");
  try {
    return ((await (await import("read-excel-file/node")).default(buf)) as unknown as { data: unknown[][] }[]).map((x) => x.data);
  } catch {
    throw new ErroApp("Não foi possível ler o ficheiro.");
  }
}

/** Histórico do ficheiro COMPRAS: substitui o que tinha sido importado antes. Só para quem gere utilizadores. */
export async function importarHistorico(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("compras", "gerir");
  return correr(s.colaborador.id, z.object({ ficheiro: z.unknown() }), fd, async (d) => {
    const { ErroApp } = await import("@/lib/dados/erros");
    const l = (await folhasExcel(d.ficheiro)).map(lerComprasHistorico).find((x) => x !== null);
    if (!l) throw new ErroApp("Não encontrei os cabeçalhos OBRA, ESPECIALIDADE, COMPRA e FORNECEDOR em nenhuma folha.");
    if (l.erros.length) throw new ErroApp(`Nada foi importado. ${l.erros.slice(0, 5).join(" ")}${l.erros.length > 5 ? ` E mais ${l.erros.length - 5}.` : ""}`);
    if (!l.linhas.length) throw new ErroApp("O ficheiro não tem linhas com valores.");
    const r = await importarHistoricoBD(l, s.colaborador.id);
    return `${r.linhas} linhas importadas (${l.vazias} sem valores ficaram de fora). Obras criadas: ${r.obrasNovas}. Fornecedor reconhecido em ${r.comFornecedor} de ${r.comTexto} linhas; nas outras fica o texto do Excel.`;
  }, "/compras", "/analise", "/obras", "/familias");
}

async function linhasDoOrcamento(f: unknown, tipo: keyof typeof TIPOS_MAPA) {
  const { ErroApp } = await import("@/lib/dados/erros");
  const folhas = await folhasExcel(f);
  // Serve a primeira folha com os cabeçalhos do mapa e linhas com quantidade.
  const lidas = folhas.map((x) => lerLinhasMapa(x, tipo)).filter((x) => x !== null);
  const r = lidas.find((x) => x.linhas.length) ?? lidas[0];
  if (!r) throw new ErroApp("Não encontrei os cabeçalhos ARTIGO, DESCRIÇÃO, UN, QT, FAM., VENDA e SECO em nenhuma folha.");
  if (r.erros.length) throw new ErroApp(r.erros.slice(0, 5).join(" ") + (r.erros.length > 5 ? ` E mais ${r.erros.length - 5}.` : ""));
  if (!r.linhas.length) throw new ErroApp("O ficheiro não tem linhas com quantidade.");
  if (r.linhas.length > MAX_LINHAS_MAPA) throw new ErroApp(`O ficheiro tem ${r.linhas.length} linhas: o máximo é ${MAX_LINHAS_MAPA}.`);
  return r.linhas;
}

export async function guardarMapa(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("mapas", "editar");
  return correr(s.colaborador.id, z.object({ id: uuid, objetivo_pct: objetivo, observacoes: textoOpc(2000) }), fd,
    async ({ id, ...d }) => { await atualizarMapaBD(id, d); return comExcel("Mapa guardado.", [id]); }, "/mapas", "/compras");
}

export async function apagarMapa(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("mapas", "anular");
  let obra = "";
  const r = await correr(s.colaborador.id, z.object({ id: uuid }), fd, async (d) => { obra = await apagarMapaBD(d.id); return "Mapa apagado."; }, "/mapas", "/compras");
  if (r.erro) return r;
  redirect(`/mapas?obra=${obra}`);
}

/** Na listagem: fica na mesma página, com os filtros. */
export async function eliminarMapaLista(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("mapas", "anular");
  return correr(s.colaborador.id, z.object({ id: uuid }), fd, async (d) => { await apagarMapaBD(d.id); return "Mapa eliminado."; }, "/mapas", "/compras");
}

export type ResultadoPedidos = Resultado & { pedidos?: string[] };

export async function pedirPropostasMapa(_: ResultadoPedidos, fd: FormData): Promise<ResultadoPedidos> {
  const s = await exigir("mapas", "editar");
  const ids = z.array(z.guid()).min(1).max(30).safeParse(fd.getAll("fornecedores"));
  if (!ids.success) return { erro: "Escolha entre 1 e 30 fornecedores." };
  let pedidos: string[] = [];
  const r = await correr(s.colaborador.id, z.object({ mapa_id: uuid, data_pedido: data }), fd,
    async (d) => { pedidos = (await pedirPropostasBD(d.mapa_id, [...new Set(ids.data)], d.data_pedido, s.colaborador.id)).map((p) => p.id); return comExcel("Pedidos registados.", [d.mapa_id]); }, "/mapas", "/propostas");
  return r.ok ? { ...r, pedidos } : r;
}

export type ResultadoProposta = { erro: string } | {
  origem: "excel" | "claude"; proposta_id: string | null; fornecedor_lido: string | null; precos: Record<string, number>;
  total_sem_iva: number | null; notas: string | null; extras: string[]; avisos: string[];
};

/** Lê a proposta largada no mapa e devolve os preços por linha para rever. Não grava nada. */
export async function lerPropostaMapa(fd: FormData): Promise<ResultadoProposta> {
  const s = await exigir("mapas", "editar");
  const id = uuid.safeParse(fd.get("mapa_id"));
  const f = fd.get("ficheiro");
  if (!id.success) return { erro: "Mapa inválido." };
  if (!(f instanceof File) || !f.size) return { erro: "Largue ou escolha um ficheiro." };
  if (f.size > MAX_BYTES_XLS) return { erro: "O ficheiro tem mais de 5 MB." };
  const [linhas, propostas] = await Promise.all([linhasMapa(id.data), propostasMapa(id.data)]);
  if (!linhas.length) return { erro: "Mapa não encontrado." };

  // Excel: tenta primeiro casar aqui (rápido e sem custo); o Claude só entra no que ficar por casar.
  let texto: string | null = null;
  let excel: Extract<ResultadoProposta, { origem: string }> | null = null;
  if (/\.(xlsx|xlsm|csv)$/i.test(f.name)) {
    const r = await lerFolha(f);
    if ("erro" in r) return r;
    const lidas = lerLinhasXls(r.folha).linhas;
    const c = casarPrecos(linhas, lidas);
    const n = Object.keys(c.precos).length;
    if (n) excel = { origem: "excel", proposta_id: null, fornecedor_lido: null, ...c, total_sem_iva: null, notas: null };
    if (excel && (n === linhas.length || !c.extras.length)) return excel;
    texto = folhaTexto(r.folha);
  }
  const buf = texto === null ? Buffer.from(await f.arrayBuffer()) : null;
  const t = buf ? tipoFicheiro(buf) : { tipo: "texto" as const, mime: "text/plain" };
  if ("erro" in t) return t;
  if (!(await leituraConfigurada())) {
    return excel ?? { erro: texto !== null
      ? "Não consegui casar as linhas do Excel com o mapa (preciso de Artigo ou Descrição, Quantidade e Preço unitário) e a leitura automática ainda não está configurada."
      : "A leitura de PDF e fotos ainda não está configurada: falta a chave da API do Claude em BACKOFFICE → Configurações." };
  }
  if (!(await dentroDoLimite(`leitura-ia:${s.colaborador.id}`, 30, 3600))) return excel ?? { erro: "Já leu muitos ficheiros na última hora. Tente mais tarde." };
  let l;
  try {
    l = await lerPropostaIA({ ...t, dados: buf ?? texto!, nome: f.name.slice(0, 120) }, linhas);
  } catch (e) {
    return excel ?? { erro: mensagemErro(e) };
  }
  await registarEvento("leitura_documento", "info", { colaboradorId: s.colaborador.id, detalhe: { tipo: t.tipo, bytes: f.size, linhas: l.linhas.length } }).catch(() => {});
  const precos: Record<string, number> = {};
  for (const x of l.linhas) {
    const m = linhas[x.n - 1];
    const p = Math.round(x.preco_unitario * 10000) / 10000;
    if (m && p > 0 && p <= 10_000_000 && precos[m.id] === undefined) precos[m.id] = p;
  }
  const forn = encontrarEntidade(propostas.map((p) => ({ id: p.id, nome: p.fornecedor, nif: p.fornecedor_nif })), l.fornecedor_nome, l.fornecedor_nif);
  return {
    origem: "claude", proposta_id: forn?.id ?? null, fornecedor_lido: l.fornecedor_nome, precos, total_sem_iva: l.total_sem_iva,
    notas: [l.numero_documento && `Proposta ${l.numero_documento}`, l.observacoes].filter(Boolean).join(" · ").slice(0, 2000) || null, extras: l.sem_correspondencia, avisos: l.avisos,
  };
}

const precoLinha = decimalOpc(0, 10_000_000, 4, "Preço");

/** Guarda os preços; o ficheiro largado (se houver) fica arquivado na pasta da família e o Excel do mapa é atualizado. */
export async function guardarPrecos(_: Resultado, fd: FormData): Promise<Resultado & { arquivado?: string }> {
  const s = await exigir("mapas", "editar");
  const precos = new Map<string, number>();
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("p_")) continue;
    const p = precoLinha.safeParse(v);
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Preço inválido." };
    if (p.data !== null) precos.set(k.slice(2), p.data);
  }
  const f = await ficheiroDeLeitura(fd.get("ficheiro"));
  if (f && "erro" in f) return f;
  let arquivado: string | undefined;
  const r = await correr(s.colaborador.id, z.object({ mapa_id: uuid, proposta_id: uuid, data_rececao: data, valor, link, notas: textoOpc(2000) }), fd,
    async ({ mapa_id, proposta_id, ...d }) => {
      await guardarPrecosBD(mapa_id, proposta_id, d, precos);
      let ok = "Proposta guardada.";
      const fornecedor = f && (await propostasMapa(mapa_id)).find((p) => p.id === proposta_id)?.fornecedor;
      if (f && fornecedor) {
        try {
          const a = await arquivarProposta(mapa_id, fornecedor, f);
          await guardarLinkPropostaBD(proposta_id, a.link);
          arquivado = a.link;
          ok = `Proposta guardada e arquivada como «${a.nome}».`;
        } catch (e) {
          ok = `Proposta guardada, mas o ficheiro não foi arquivado: ${mensagemErro(e)}`;
        }
      }
      return comExcel(ok, [mapa_id]);
    }, "/mapas", "/propostas");
  return { ...r, arquivado };
}

const mapaEProposta = z.object({ mapa_id: uuid, proposta_id: uuid });

export async function retirarProposta(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("mapas", "editar");
  return correr(s.colaborador.id, mapaEProposta, fd, async (d) => { await retirarPropostaBD(d.mapa_id, d.proposta_id); return comExcel("Fornecedor retirado.", [d.mapa_id]); }, "/mapas", "/propostas");
}

export async function adjudicarMapa(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("mapas", "aprovar");
  return correr(s.colaborador.id, z.object({ mapa_id: uuid, proposta_id: z.preprocess(vazio, z.guid("Escolha o fornecedor.")), data }), fd,
    async (d) => { await adjudicarMapaBD(d.mapa_id, d.proposta_id, d.data); return comExcel("Mapa adjudicado.", [d.mapa_id]); }, "/mapas", "/compras", "/propostas", "/analise");
}

export async function anularAdjudicacao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("mapas", "aprovar");
  return correr(s.colaborador.id, z.object({ mapa_id: uuid }), fd, async (d) => { await anularAdjudicacaoBD(d.mapa_id); return comExcel("Adjudicação anulada.", [d.mapa_id]); }, "/mapas", "/compras", "/propostas", "/analise");
}

export async function encomendarMapa(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("mapas", "ver");
  let doc = "";
  // A permissão de criar encomendas confirma-se em criarDocBD.
  const r = await correr(s.colaborador.id, z.object({ mapa_id: uuid }), fd, async (d) => { doc = await encomendarMapaBD(s, d.mapa_id); return "Encomenda criada."; }, "/mapas", "/documentos-emitidos");
  if (r.erro) return r;
  redirect(`/documentos-emitidos/${doc}`);
}

// ---------- Bobines ----------

const camposBobine = {
  matricula: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : v), z.string().min(1, "Indique a matrícula da bobine.").max(50)),
  descricao: textoOpc(200), fornecedor_id: z.preprocess(vazio, z.guid("Escolha o fornecedor.")), data_entrada: data,
  doc_tipo: z.preprocess(vazio, z.enum(Object.keys(TIPOS_DOC_BOBINE) as [string, ...string[]], { error: "Tipo de documento inválido." }).nullable()),
  doc_numero: textoOpc(50), notas: textoOpc(2000),
};

// O âmbito (todas ou só as das suas obras) é verificado nas funções da base de dados.
export async function criarBobine(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("bobines", "criar", "proprio");
  let id = "";
  const r = await correr(s.colaborador.id, z.object({ obra_id: uuidOpc, ...camposBobine }), fd,
    async ({ obra_id, ...d }) => { id = await criarBobineBD(s, d, obra_id); return "Bobine registada."; }, "/bobines");
  if (r.erro) return { erro: r.erro.replace("registo com esse valor", "bobine com essa matrícula, fornecedor e data de entrada") };
  redirect(`/bobines/${id}`);
}

export async function guardarBobine(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("bobines", "editar", "proprio");
  return correr(s.colaborador.id, z.object({ id: uuid, ...camposBobine }), fd, async ({ id, ...d }) => { await atualizarBobineBD(s, id, d); return "Bobine guardada."; }, "/bobines");
}

export async function transferirBobine(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("bobines", "editar", "proprio");
  return correr(s.colaborador.id, z.object({ id: uuid, para: uuidOpc, data, notas: textoOpc(500) }), fd,
    async (d) => { await transferirBobineBD(s, d.id, d.para, d.data, d.notas); return "Transferência registada."; }, "/bobines");
}

export async function devolverBobine(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("bobines", "editar", "proprio");
  return correr(s.colaborador.id, z.object({ id: uuid, data, doc_saida: textoOpc(50) }), fd,
    async (d) => { await devolverBobineBD(s, d.id, d.data, d.doc_saida); return "Devolução registada."; }, "/bobines");
}

// ---------- QR code ----------

/** Identifica a ferramenta ou viatura de um QR code lido. Só devolve o que a pessoa pode ver. */
export async function identificarQr(texto: string): Promise<{ href?: string; erro?: string }> {
  const s = await getSessao();
  if (!pode(s, "equipamentos", "ver") && !pode(s, "frota", "ver")) return { erro: "Sem acesso a ferramentas e viaturas." };
  const c = typeof texto === "string" ? lerCodigoQr(texto) : null;
  if (!c) return { erro: "O QR code está vazio." };
  const href = await identificarBD(s, c);
  return href ? { href } : { erro: "Não encontrei nenhuma ferramenta ou viatura a que tenha acesso com este código." };
}
