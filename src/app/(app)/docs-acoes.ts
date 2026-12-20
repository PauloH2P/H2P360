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
  importarLinhasBD, importarXlsBD, reabrirDocBD, removerLinhaBD,
} from "@/lib/dados/docs";
import { MAX_BYTES_XLS, MAX_LINHAS_XLS, NATUREZAS, TIPOS_ENTIDADE, lerCsv, lerLinhasXls } from "@/lib/documentos";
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

export async function importarXls(_: Resultado, fd: FormData): Promise<Resultado> {
  const f = fd.get("ficheiro");
  if (!(f instanceof File) || !f.size) return { erro: "Escolha o ficheiro Excel." };
  if (f.size > MAX_BYTES_XLS) return { erro: "O ficheiro tem mais de 5 MB." };
  const iva = decimalOpc(0, 100, 2, "IVA").safeParse(fd.get("iva_pct"));
  if (!iva.success || iva.data === null) return { erro: "Indique a taxa de IVA a aplicar." };
  const nome = f.name.toLowerCase();
  let folha: unknown[][];
  try {
    const buf = Buffer.from(await f.arrayBuffer());
    if (nome.endsWith(".csv")) folha = lerCsv(buf.toString("utf8"));
    else if (nome.endsWith(".xlsx") || nome.endsWith(".xlsm")) {
      // Um .xlsx é um ZIP: confirma a assinatura antes de o abrir.
      if (!(buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)) return { erro: "O ficheiro não é um Excel .xlsx válido." };
      const { readSheet } = await import("read-excel-file/node");
      folha = (await readSheet(buf)) as unknown[][];
    } else return { erro: "Formato não suportado: use .xlsx (no Excel, Guardar como → Livro do Excel) ou .csv." };
  } catch {
    return { erro: "Não foi possível ler o ficheiro. Confirme que é um Excel .xlsx válido." };
  }
  const { linhas, erros } = lerLinhasXls(folha);
  if (erros.length) return { erro: erros.slice(0, 5).join(" ") };
  if (!linhas.length) return { erro: "O ficheiro não tem linhas com quantidade." };
  if (linhas.length > MAX_LINHAS_XLS) return { erro: `Máximo de ${MAX_LINHAS_XLS} linhas por documento.` };
  return noDoc(fd, (s, id) => importarXlsBD(s, id, linhas, iva.data!), (r) => {
    const x = r as { linhas: number; ligadas: number };
    return `${x.linhas} linha(s) importada(s), ${x.ligadas} ligada(s) a artigos.`;
  });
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
