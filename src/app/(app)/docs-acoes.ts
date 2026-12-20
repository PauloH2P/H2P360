"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigir, getSessao } from "@/lib/auth";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { mensagemErro } from "@/lib/dados/erros";
import {
  adicionarLinhaBD, anularDocBD, atualizarDocBD, atualizarLinhaBD, criarDocBD, duplicarDocBD, fecharDocBD, guardarSerieBD, guardarTipoBD,
  importarLinhasBD, importarXlsBD, listaClientes, listaFornecedoresAtivos, reabrirDocBD, removerLinhaBD,
} from "@/lib/dados/docs";
import { listaObras } from "@/lib/dados/compras";
import {
  MAX_BYTES_LEITURA, MAX_BYTES_XLS, MAX_LINHAS_XLS, NATUREZAS, TIPOS_ENTIDADE, encontrarEntidade, lerCsv, lerLinhasXls, type LinhaXls,
} from "@/lib/documentos";
import { leituraConfigurada, lerDocumentoIA } from "@/lib/leitura-ia";
import { pode } from "@/lib/permissoes";
import { dataOpc, decimalOpc, enumDe, lerForm, textoObrig, textoOpc, uuid, uuidOpc } from "@/lib/validacao";
import type { Resultado } from "./acoes";

type Sessao = Awaited<ReturnType<typeof getSessao>>;

async function limite(colaboradorId: string): Promise<Resultado | null> {
  if (await dentroDoLimite(`escrita:${colaboradorId}`, 60, 60)) return null;
  await registarEvento("limite_excedido", "aviso", { colaboradorId, detalhe: { acao: "escrita" } });
  return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
}

const simNao = z.preprocess((v) => v === "sim" || v === "on", z.boolean());
const ativoSel = z.preprocess((v) => v !== "nao", z.boolean());
const unidade = z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null),
  z.string().regex(/^[A-Za-z0-9²³]{1,10}$/, "Unidade inválida.").nullable());

/** Corre uma alteração a um documento: a permissão confirma-se dentro da transação (âmbito próprio incluído). */
async function noDoc(fd: FormData, fn: (s: Sessao, id: string) => Promise<unknown>, ok: string | ((r: unknown) => string)): Promise<Resultado> {
  const s = await getSessao();
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const id = uuid.safeParse(fd.get("documento_id"));
  if (!id.success) return { erro: "Documento inválido." };
  let r: unknown;
  try {
    r = await fn(s, id.data);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath(`/documentos-emitidos/${id.data}`);
  revalidatePath("/documentos-emitidos");
  return { ok: typeof ok === "string" ? ok : ok(r) };
}

// ---------- Cabeçalho ----------

const esquemaCabecalho = z.object({
  id: uuidOpc,
  tipo_documento_id: z.preprocess((v) => v || undefined, z.guid("Escolha o tipo de documento.")),
  serie_id: z.preprocess((v) => v || undefined, z.guid("Escolha a série.")),
  data: dataOpc,
  obra_id: z.preprocess((v) => v || undefined, z.guid("Escolha a obra.")),
  cliente_id: uuidOpc,
  fornecedor_id: uuidOpc,
  morada_descarga_id: uuidOpc,
  responsavel_id: uuidOpc,
  observacoes: textoOpc(4000),
});

export async function guardarDocumento(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await getSessao();
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaCabecalho, fd);
  if (!v.ok) return { erro: v.erro };
  const { id, ...d } = v.dados;
  let novo: string;
  try {
    if (id) {
      await atualizarDocBD(s, id, d);
      revalidatePath(`/documentos-emitidos/${id}`);
      return { ok: "Documento guardado." };
    }
    novo = await criarDocBD(s, d);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/documentos-emitidos");
  redirect(`/documentos-emitidos/${novo}`);
}

// ---------- Linhas ----------

const esquemaLinha = z.object({
  artigo_id: uuidOpc,
  referencia: textoOpc(50),
  designacao: textoOpc(500),
  quantidade: decimalOpc(0.001, 10_000_000, 3, "Quantidade").refine((q) => q !== null, "Indique a quantidade."),
  unidade,
  preco_unitario: decimalOpc(0, 1_000_000, 4, "Preço"),
  desconto_pct: decimalOpc(0, 100, 2, "Desconto"),
  iva_pct: decimalOpc(0, 100, 2, "IVA"),
});

export async function adicionarLinha(_: Resultado, fd: FormData): Promise<Resultado> {
  const v = lerForm(esquemaLinha, fd);
  if (!v.ok) return { erro: v.erro };
  const d = { ...v.dados, quantidade: v.dados.quantidade! };
  return noDoc(fd, (s, id) => adicionarLinhaBD(s, id, d), "Linha acrescentada.");
}

const esquemaEditarLinha = z.object({
  linha_id: uuid,
  quantidade: decimalOpc(0.001, 10_000_000, 3, "Quantidade").refine((q) => q !== null, "Indique a quantidade."),
  preco_unitario: decimalOpc(0, 1_000_000, 4, "Preço"),
  desconto_pct: decimalOpc(0, 100, 2, "Desconto"),
  iva_pct: decimalOpc(0, 100, 2, "IVA"),
});

export async function editarLinha(_: Resultado, fd: FormData): Promise<Resultado> {
  const v = lerForm(esquemaEditarLinha, fd);
  if (!v.ok) return { erro: v.erro };
  const { linha_id, ...d } = v.dados;
  return noDoc(fd, (s, id) => atualizarLinhaBD(s, id, linha_id, {
    quantidade: d.quantidade!, preco_unitario: d.preco_unitario ?? 0, desconto_pct: d.desconto_pct ?? 0, iva_pct: d.iva_pct ?? 23,
  }), "Linha guardada.");
}

export async function removerLinha(_: Resultado, fd: FormData): Promise<Resultado> {
  const l = uuid.safeParse(fd.get("linha_id"));
  if (!l.success) return { erro: "Linha inválida." };
  return noDoc(fd, (s, id) => removerLinhaBD(s, id, l.data), "Linha removida.");
}

/** Importar linhas de outros documentos: campos q_<linha_id> com a quantidade a levar. */
export async function importarLinhas(_: Resultado, fd: FormData): Promise<Resultado> {
  const escolhas = new Map<string, number>();
  const q = decimalOpc(0, 10_000_000, 3, "Quantidade");
  for (const [k, v] of fd) {
    if (!k.startsWith("q_")) continue;
    const id = k.slice(2);
    if (!uuid.safeParse(id).success) return { erro: "Linha inválida." };
    if (!fd.getAll("sel").includes(id)) continue;
    const n = q.safeParse(v);
    if (!n.success) return { erro: n.error.issues[0]?.message ?? "Quantidade inválida." };
    if (n.data) escolhas.set(id, n.data);
  }
  const agrupar = fd.get("agrupar") === "sim";
  return noDoc(fd, (s, id) => importarLinhasBD(s, id, escolhas, agrupar), (n) => `${n} linha(s) importada(s).`);
}

/** Abre um .xlsx/.xlsm/.csv numa folha (lista de linhas). */
async function lerFolha(f: File): Promise<{ folha: unknown[][] } | { erro: string }> {
  const nome = f.name.toLowerCase();
  try {
    const buf = Buffer.from(await f.arrayBuffer());
    if (nome.endsWith(".csv")) return { folha: lerCsv(buf.toString("utf8")) };
    if (nome.endsWith(".xlsx") || nome.endsWith(".xlsm")) {
      // Um .xlsx é um ZIP: confirma a assinatura antes de o abrir.
      if (!(buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)) return { erro: "O ficheiro não é um Excel .xlsx válido." };
      const { readSheet } = await import("read-excel-file/node");
      return { folha: (await readSheet(buf)) as unknown[][] };
    }
    return { erro: "Formato não suportado: use .xlsx (no Excel, Guardar como → Livro do Excel) ou .csv." };
  } catch {
    return { erro: "Não foi possível ler o ficheiro. Confirme que é um Excel .xlsx válido." };
  }
}

async function linhasDeExcel(f: File): Promise<{ linhas: LinhaXls[] } | { erro: string }> {
  if (f.size > MAX_BYTES_XLS) return { erro: "O ficheiro tem mais de 5 MB." };
  const r = await lerFolha(f);
  if ("erro" in r) return r;
  const { linhas, erros } = lerLinhasXls(r.folha);
  if (erros.length) return { erro: erros.slice(0, 5).join(" ") };
  if (!linhas.length) return { erro: "O ficheiro não tem linhas com quantidade." };
  if (linhas.length > MAX_LINHAS_XLS) return { erro: `Máximo de ${MAX_LINHAS_XLS} linhas por documento.` };
  return { linhas };
}

export async function importarXls(_: Resultado, fd: FormData): Promise<Resultado> {
  const f = fd.get("ficheiro");
  if (!(f instanceof File) || !f.size) return { erro: "Escolha o ficheiro Excel." };
  const iva = decimalOpc(0, 100, 2, "IVA").safeParse(fd.get("iva_pct"));
  if (!iva.success || iva.data === null) return { erro: "Indique a taxa de IVA a aplicar." };
  const r = await linhasDeExcel(f);
  if ("erro" in r) return r;
  return noDoc(fd, (s, id) => importarXlsBD(s, id, r.linhas, iva.data!), (x) => {
    const y = x as { linhas: number; ligadas: number };
    return `${y.linhas} linha(s) importada(s), ${y.ligadas} ligada(s) a artigos.`;
  });
}

// ---------- Novo documento num só passo (cabeçalho + linhas) ----------

const esquemaLinhaNova = z.object({
  artigo_id: z.guid().nullable().optional(),
  referencia: z.string().trim().max(50).nullable().optional(),
  designacao: z.string().trim().max(500).nullable().optional(),
  quantidade: z.number().min(0.001, "Quantidade maior que zero em todas as linhas.").max(10_000_000),
  unidade: z.string().trim().regex(/^[A-Za-z0-9²³]{1,10}$/, "Unidade inválida.").nullable().optional(),
  preco_unitario: z.number().min(0, "Preço negativo.").max(1_000_000).nullable().optional(),
  desconto_pct: z.number().min(0).max(100, "Desconto entre 0 e 100 %.").nullable().optional(),
  iva_pct: z.number().min(0).max(100, "IVA entre 0 e 100 %.").nullable().optional(),
});

export async function criarDocumentoCompleto(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await getSessao();
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaCabecalho, fd);
  if (!v.ok) return { erro: v.erro };
  // Um documento novo nunca traz id.
  const { id: _semId, ...d } = v.dados; // eslint-disable-line @typescript-eslint/no-unused-vars
  if (!d.responsavel_id) return { erro: "Escolha o responsável da obra." };
  let bruto: unknown;
  try { bruto = JSON.parse(String(fd.get("linhas") ?? "[]")); } catch { return { erro: "Linhas inválidas." }; }
  const l = z.array(esquemaLinhaNova).max(MAX_LINHAS_XLS, `Máximo de ${MAX_LINHAS_XLS} linhas por documento.`).safeParse(bruto);
  if (!l.success) return { erro: l.error.issues[0]?.message ?? "Linhas inválidas." };
  const linhas = l.data.filter((x) => x.designacao || x.artigo_id || x.referencia).map((x) => ({
    artigo_id: x.artigo_id ?? null, referencia: x.referencia || null, designacao: x.designacao || null, quantidade: Math.round(x.quantidade * 1000) / 1000,
    unidade: x.unidade || null, preco_unitario: x.preco_unitario ?? null, desconto_pct: x.desconto_pct ?? 0, iva_pct: x.iva_pct ?? 23,
  }));
  if (!linhas.length) return { erro: "Acrescente pelo menos uma linha com designação e quantidade." };
  let novo: string;
  try {
    novo = await criarDocBD(s, d, linhas);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/documentos-emitidos");
  redirect(`/documentos-emitidos/${novo}`);
}

/** Lê as linhas de um Excel para o ecrã de novo documento (não grava nada). */
export async function linhasExcelNovo(fd: FormData): Promise<{ erro: string } | { linhas: LinhaXls[] }> {
  const s = await getSessao();
  if (!pode(s, "encomendas", "criar") && !pode(s, "requisicoes", "criar")) return { erro: "Sem permissão." };
  const f = fd.get("ficheiro");
  if (!(f instanceof File) || !f.size) return { erro: "Escolha o ficheiro Excel." };
  return linhasDeExcel(f);
}

// ---------- Ler um ficheiro largado na zona (PDF, foto ou Excel) ----------

export type LinhaLida = LinhaXls & { iva_pct: number | null };
export type ResultadoLeitura =
  | { erro: string }
  | {
      origem: "excel" | "claude"; tipo: string | null; entidade_nome: string | null; entidade_nif: string | null; fornecedor_id: string | null; cliente_id: string | null;
      obra_id: string | null; obra_lida: string | null; data: string | null; numero_documento: string | null; observacoes: string | null;
      linhas: LinhaLida[]; total_sem_iva: number | null; total_com_iva: number | null; avisos: string[];
    };

const dataIso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export async function lerFicheiroDocumento(fd: FormData): Promise<ResultadoLeitura> {
  const s = await getSessao();
  if (!pode(s, "encomendas", "criar") && !pode(s, "requisicoes", "criar")) return { erro: "Sem permissão para criar documentos." };
  const f = fd.get("ficheiro");
  if (!(f instanceof File) || !f.size) return { erro: "Largue ou escolha um ficheiro." };
  if (f.size > MAX_BYTES_LEITURA) return { erro: "O ficheiro tem mais de 10 MB." };
  const nome = f.name.toLowerCase();
  const vazio = { tipo: null, entidade_nome: null, entidade_nif: null, fornecedor_id: null, cliente_id: null, obra_id: null, obra_lida: null,
    data: null, numero_documento: null, observacoes: null, total_sem_iva: null, total_com_iva: null };

  // Excel/CSV: primeiro tenta ler as colunas aqui (rápido e sem custo); só vai ao Claude se não reconhecer o formato.
  let texto: string | null = null;
  if (/\.(xlsx|xlsm|csv)$/.test(nome)) {
    const r = await lerFolha(f);
    if ("erro" in r) return r;
    const { linhas, erros } = lerLinhasXls(r.folha);
    if (linhas.length && !erros.length && linhas.length <= MAX_LINHAS_XLS) {
      return { origem: "excel", ...vazio, linhas: linhas.map((l) => ({ ...l, iva_pct: null })), avisos: [] };
    }
    texto = r.folha.slice(0, 600).map((row) => row.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? ""))).join(" | ")).join("\n");
  }

  const buf = texto === null ? Buffer.from(await f.arrayBuffer()) : null;
  let tipoF: "pdf" | "imagem" | "texto" = "texto";
  let mime = "text/plain";
  if (buf) {
    // Confirma o tipo pelos primeiros bytes, não só pela extensão.
    const ini = buf.subarray(0, 12);
    if (ini.subarray(0, 5).toString("latin1") === "%PDF-") { tipoF = "pdf"; mime = "application/pdf"; }
    else if (ini[0] === 0xff && ini[1] === 0xd8) { tipoF = "imagem"; mime = "image/jpeg"; }
    else if (ini.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) { tipoF = "imagem"; mime = "image/png"; }
    else if (ini.subarray(0, 4).toString("latin1") === "RIFF" && ini.subarray(8, 12).toString("latin1") === "WEBP") { tipoF = "imagem"; mime = "image/webp"; }
    else return { erro: "Formato não suportado. Use PDF, JPG, PNG, WEBP, Excel (.xlsx) ou CSV." };
    if (tipoF === "imagem" && buf.length > 5 * 1024 * 1024) return { erro: "A fotografia tem mais de 5 MB. Tire-a com menos resolução." };
  }

  if (!(await leituraConfigurada())) {
    return { erro: texto !== null
      ? "Não reconheci as colunas do Excel (Designação e Quantidade) e a leitura automática ainda não está configurada."
      : "A leitura automática de PDF e fotos ainda não está configurada (falta a chave da API do Claude em BACKOFFICE → Configurações)." };
  }
  if (!(await dentroDoLimite(`leitura-ia:${s.colaborador.id}`, 30, 3600))) {
    await registarEvento("limite_excedido", "aviso", { colaboradorId: s.colaborador.id, detalhe: { acao: "leitura-ia" } });
    return { erro: "Já leu muitos ficheiros na última hora. Tente mais tarde." };
  }

  let l;
  try {
    l = await lerDocumentoIA({ tipo: tipoF, mime, dados: buf ?? texto!, nome: f.name.slice(0, 120) });
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  await registarEvento("leitura_documento", "info", { colaboradorId: s.colaborador.id, detalhe: { tipo: tipoF, bytes: f.size, linhas: l.linhas.length } }).catch(() => {});

  const [fornecedores, clientes, obras] = await Promise.all([listaFornecedoresAtivos(), listaClientes(), listaObras()]);
  const forn = encontrarEntidade(fornecedores, l.entidade_nome, l.entidade_nif);
  const cli = forn ? null : encontrarEntidade(clientes, l.entidade_nome, l.entidade_nif);
  const cod = l.obra?.toUpperCase().match(/\b[A-Z]{1,4}\s?-?\d{2,5}\b/)?.[0].replace(/[\s-]/g, "");
  const obra = l.obra ? obras.find((o) => (cod && o.codigo.toUpperCase().replace(/[\s-]/g, "") === cod)) ?? encontrarEntidade(obras, l.obra, null) : null;
  const avisos = [...l.avisos];
  if (l.entidade_nome && !forn && !cli) avisos.push(`Não encontrei "${l.entidade_nome}"${l.entidade_nif ? ` (NIF ${l.entidade_nif})` : ""} nos fornecedores: escolha-o à mão ou crie-o primeiro.`);
  const linhas: LinhaLida[] = l.linhas.slice(0, MAX_LINHAS_XLS).filter((x) => x.designacao.trim() && x.quantidade > 0).map((x) => ({
    referencia: x.referencia?.trim().slice(0, 50) || null, designacao: x.designacao.trim().slice(0, 500), quantidade: Math.round(x.quantidade * 1000) / 1000,
    unidade: x.unidade?.trim() || null, preco_unitario: Math.max(0, Math.round((x.preco_unitario ?? 0) * 10000) / 10000),
    desconto_pct: Math.min(100, Math.max(0, x.desconto_pct ?? 0)), iva_pct: x.iva_pct == null ? null : Math.min(100, Math.max(0, x.iva_pct)),
  }));
  if (l.linhas.length > MAX_LINHAS_XLS) avisos.push(`O documento tem ${l.linhas.length} linhas: só entram as primeiras ${MAX_LINHAS_XLS}.`);
  return {
    origem: "claude", tipo: l.tipo_documento, entidade_nome: l.entidade_nome, entidade_nif: l.entidade_nif, fornecedor_id: forn?.id ?? null, cliente_id: cli?.id ?? null,
    obra_id: obra?.id ?? null, obra_lida: l.obra, data: dataIso(l.data), numero_documento: l.numero_documento, observacoes: l.observacoes,
    linhas, total_sem_iva: l.total_sem_iva, total_com_iva: l.total_com_iva, avisos,
  };
}

// ---------- Estado ----------

export async function mudarEstadoDocumento(_: Resultado, fd: FormData): Promise<Resultado> {
  const p = z.enum(["fechar", "reabrir", "anular"]).safeParse(fd.get("para"));
  if (!p.success) return { erro: "Opção inválida." };
  const fn = { fechar: fecharDocBD, reabrir: reabrirDocBD, anular: anularDocBD }[p.data];
  return noDoc(fd, (s, id) => fn(s, id), { fechar: "Documento fechado.", reabrir: "Documento reaberto.", anular: "Documento anulado." }[p.data]);
}

export async function duplicarDocumento(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await getSessao();
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const id = uuid.safeParse(fd.get("documento_id"));
  if (!id.success) return { erro: "Documento inválido." };
  let novo: string;
  try {
    novo = await duplicarDocBD(s, id.data);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/documentos-emitidos");
  redirect(`/documentos-emitidos/${novo}`);
}

// ---------- Conf. Documentos e Séries ----------

const esquemaTipo = z.object({
  id: uuidOpc,
  codigo: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() || null : v),
    z.string().regex(/^[A-Z0-9]{1,10}$/, "Código: letras e números (máx. 10).").nullable()),
  nome: textoObrig(80, "O nome do documento é obrigatório."),
  tipo_entidade: enumDe(Object.keys(TIPOS_ENTIDADE) as [string, ...string[]]),
  natureza: enumDe(Object.keys(NATUREZAS) as [string, ...string[]], "outro"),
  movimenta_stock: simNao,
  permite_template: simNao,
  obriga_morada_descarga: simNao,
  ativo: ativoSel,
  ordem: z.preprocess((v) => (v === "" || v === null || v === undefined ? 0 : Number(v)), z.number().int().min(0).max(9999)),
});

export async function guardarTipoDocumentoEmitido(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("encomendas", "gerir");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaTipo, fd);
  if (!v.ok) return { erro: v.erro };
  const series = fd.getAll("series").map(String);
  if (series.some((x) => !uuid.safeParse(x).success)) return { erro: "Série inválida." };
  const { id, ...d } = v.dados;
  try {
    await guardarTipoBD(id, d, series);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "tipo com esse código") };
  }
  revalidatePath("/conf-documentos");
  return { ok: "Tipo de documento guardado." };
}

const esquemaSerie = z.object({
  id: uuidOpc,
  nome: textoObrig(20, "O nome da série é obrigatório."),
  data_inicio: dataOpc,
  data_fim: dataOpc,
  ativo: ativoSel,
}).refine((x) => !x.data_inicio || !x.data_fim || x.data_fim >= x.data_inicio, { message: "A data de fim é anterior ao início." });

export async function guardarSerie(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("encomendas", "gerir");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaSerie, fd);
  if (!v.ok) return { erro: v.erro };
  const { id, ...d } = v.dados;
  try {
    await guardarSerieBD(id, d);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "série com esse nome") };
  }
  revalidatePath("/series");
  return { ok: "Série guardada." };
}
