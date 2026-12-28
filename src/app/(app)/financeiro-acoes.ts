"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigir } from "@/lib/auth";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { ErroApp, mensagemErro } from "@/lib/dados/erros";
import {
  apagarAutoBD, apagarLinhaContratoBD, gravarFaturasTOConline, guardarAutoBD, guardarLinhaContratoBD, guardarQuantidadesBD, importarContabilidadeBD, importarContratoBD, mudarObraFaturaBD,
} from "@/lib/dados/financeiro";
import { faturasTOConline } from "@/lib/dados/toconline";
import { MAX_LINHAS_CONTRATO, TIPOS_AUTO, escolherFolhas, lerContabilidade, type FolhaExcel, type TipoAuto } from "@/lib/financeiro";
import { MAX_BYTES_XLS } from "@/lib/documentos";
import { euro } from "@/lib/compras";
import { dataOpc, decimalOpc, enumDe, lerForm, textoObrig, textoOpc, uuid, uuidOpc } from "@/lib/validacao";
import type { Resultado } from "./acoes";

const CAMINHOS = ["/faturacao", "/analise", "/compras", "/obras"];

async function correr<S extends z.ZodType>(quem: string, esquema: S, fd: FormData, fn: (d: z.infer<S>) => Promise<string>): Promise<Resultado> {
  if (!(await dentroDoLimite(`escrita:${quem}`, 60, 60))) {
    await registarEvento("limite_excedido", "aviso", { colaboradorId: quem, detalhe: { acao: "escrita" } });
    return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
  }
  const v = lerForm(esquema, fd);
  if (!v.ok) return { erro: v.erro };
  try {
    const ok = await fn(v.dados);
    for (const c of CAMINHOS) revalidatePath(c, "layout");
    return { ok };
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
}

const valor = decimalOpc(0, 100_000_000, 2, "Valor");
const tipoAuto = enumDe(Object.keys(TIPOS_AUTO) as TipoAuto[], "contratual");
const obra = z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.guid("Escolha a obra."));

// ---------- Autos ----------

export async function guardarAuto(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("autos", fd.get("id") ? "editar" : "criar");
  let abrir = "";
  const r = await correr(s.colaborador.id, z.object({
    id: uuidOpc, obra_id: obra, tipo: tipoAuto,
    numero: decimalOpc(1, 999, 0, "N.º do auto").refine((n) => n !== null, "Indique o n.º do auto.").transform((n) => n!),
    mes: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Indique o mês do auto (AAAA-MM).").transform((m) => `${m}-01`),
    valor_enviado: valor.optional().transform((v) => v ?? null), data_envio: dataOpc, valor_aprovado: valor, data_aprovacao: dataOpc, n_fatura: textoOpc(50), notas: textoOpc(1000),
  }).refine((a) => (a.valor_aprovado === null) === (a.data_aprovacao === null), "Indique o valor aprovado e a data de aprovação em conjunto."), fd, async ({ id, ...d }) => {
    const novo = await guardarAutoBD(id, d, s.colaborador.id);
    if (!id && d.valor_enviado === null) abrir = novo; // vai medir as linhas
    return "Auto guardado.";
  });
  if (abrir) redirect(`/faturacao/autos/${abrir}`);
  return r.erro ? { erro: r.erro.replace("registo com esse valor", "auto com esse número nesta obra") } : r;
}

export async function apagarAuto(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("autos", "anular");
  const r = await correr(s.colaborador.id, z.object({ id: uuid }), fd, async (d) => { await apagarAutoBD(d.id); return "Auto apagado."; });
  if (r.ok && fd.get("voltar")) redirect("/faturacao?ver=autos");
  return r;
}

// Os preços importados do Excel podem ter até 10 casas decimais.
const precoLinha = z.preprocess((v) => { const t = String(v ?? "").replace(/\s/g, "").replace(",", "."); return t === "" ? null : Number(t); },
  z.number({ error: "Preço inválido." }).min(0, "O preço não pode ser negativo.").max(100_000_000, "Preço demasiado alto.").nullable()).transform((n) => (n === null ? null : Number(n.toFixed(10))));

const quantidades = z.string().max(300_000).transform((t, ctx) => {
  try {
    const o = z.record(z.guid(), z.number().min(-100_000_000).max(100_000_000)).parse(JSON.parse(t));
    return new Map(Object.entries(o).map(([k, v]) => [k, Number(v.toFixed(6))]));
  } catch {
    ctx.addIssue({ code: "custom", message: "Há uma quantidade inválida." });
    return z.NEVER;
  }
});

export async function guardarQuantidades(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("autos", "editar");
  return correr(s.colaborador.id, z.object({ id: uuid, quantidades }), fd, async (d) => { await guardarQuantidadesBD(d.id, d.quantidades); return "Quantidades guardadas."; });
}

// ---------- Artigos do contrato ----------

async function abrirExcel(f: unknown): Promise<Buffer> {
  if (!(f instanceof File) || !f.size) throw new ErroApp("Escolha o ficheiro Excel.");
  if (f.size > MAX_BYTES_XLS) throw new ErroApp("O ficheiro tem mais de 5 MB.");
  if (!/\.xls[xm]$/i.test(f.name)) throw new ErroApp("Formato não suportado: use .xlsx ou .xlsm.");
  const buf = Buffer.from(await f.arrayBuffer());
  if (buf.length < 4 || buf.readUInt32BE(0) !== 0x504b0304) throw new ErroApp("O ficheiro não é um Excel válido.");
  return buf;
}

export async function importarContrato(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("autos", "criar");
  return correr(s.colaborador.id, z.object({ obra_id: obra, aprovados: z.unknown(), ficheiro: z.unknown() }), fd, async (d) => {
    const buf = await abrirExcel(d.ficheiro);
    let folhas: FolhaExcel[];
    try { folhas = (await (await import("read-excel-file/node")).default(buf)) as unknown as FolhaExcel[]; } catch { throw new ErroApp("Não foi possível ler o ficheiro."); }
    const { contratos, ignoradas } = escolherFolhas(folhas);
    const lidos = Object.values(contratos);
    if (!lidos.length) throw new ErroApp("Não encontrei os cabeçalhos Pos., Designação, Qt. Contrato e Valor Unit. (autos), nem Descrição, QT e VENDA (orçamento), em nenhuma folha.");
    if (lidos.some((c) => c.linhas.length > MAX_LINHAS_CONTRATO)) throw new ErroApp(`O ficheiro tem mais de ${MAX_LINHAS_CONTRATO} linhas.`);
    const feito = await importarContratoBD(d.obra_id, contratos, d.aprovados === "1", s.colaborador.id);
    return feito.map((f) => `${TIPOS_AUTO[f.tipo]}: ${f.linhas} artigos, ${euro(f.contrato)}${f.autos.length ? `; autos ${f.autos.map((a) => `n.º ${a.numero} ${euro(a.valor)}`).join(", ")}` : ""}.`).join(" ")
      + (ignoradas.length ? ` Folhas que ficaram de fora: ${ignoradas.join(", ").slice(0, 200)}.` : "");
  });
}

export async function guardarLinhaContrato(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("autos", "editar");
  return correr(s.colaborador.id, z.object({
    id: uuidOpc, obra_id: obra, tipo: tipoAuto, artigo: textoOpc(50), descricao: textoObrig(2000, "Indique a designação."), unidade: textoOpc(10),
    quantidade: decimalOpc(0, 100_000_000, 6, "Quantidade"), preco_unit: precoLinha,
  }).refine((l) => (l.quantidade === null) === (l.preco_unit === null), "Indique a quantidade e o preço em conjunto. Um título fica sem os dois."), fd,
  async ({ id, obra_id, tipo, ...d }) => { await guardarLinhaContratoBD(id, obra_id, tipo, d); return "Artigo guardado."; });
}

export async function apagarLinhaContrato(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("autos", "editar");
  return correr(s.colaborador.id, z.object({ id: uuid, obra_id: obra }), fd, async (d) => { await apagarLinhaContratoBD(d.id, d.obra_id); return "Artigo apagado."; });
}

// ---------- Faturas de venda e estrutura ----------

const semObras = (l: string[]) => (l.length ? ` Obras que não existem na app (as faturas ficam sem obra): ${l.slice(0, 15).join(", ")}${l.length > 15 ? "…" : ""}.` : "");
const ligados = (n: number) => (n ? ` Autos ligados à fatura: ${n}.` : "");

/** Só lê do TOConline: não emite nem altera documentos lá. */
export async function atualizarFaturas(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("autos", "editar");
  if (!(await dentroDoLimite(`toconline:${s.colaborador.id}`, 10, 60))) return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
  return correr(s.colaborador.id, z.object({}), fd, async () => {
    const faturas = await faturasTOConline();
    if (!faturas.length) throw new ErroApp("O TOConline não devolveu nenhuma fatura. Nada foi alterado.");
    const r = await gravarFaturasTOConline(faturas);
    return `${faturas.length} faturas e notas lidas do TOConline.${r.anuladas ? ` Anuladas: ${r.anuladas}.` : ""}${ligados(r.ligados)}${semObras(r.desconhecidas)}`;
  });
}

export async function mudarObraFatura(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("autos", "editar");
  return correr(s.colaborador.id, z.object({ id: uuid, obra_id: uuidOpc }), fd, async (d) => { await mudarObraFaturaBD(d.id, d.obra_id); return "Guardado."; });
}

export async function importarContabilidade(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("analise", "gerir");
  return correr(s.colaborador.id, z.object({ ficheiro: z.unknown() }), fd, async (d) => {
    const buf = await abrirExcel(d.ficheiro);
    const { readSheet } = await import("read-excel-file/node");
    let folha: unknown[][];
    try { folha = (await readSheet(buf, "Dados")) as unknown[][]; } catch { throw new ErroApp("Não encontrei a folha Dados neste ficheiro."); }
    const c = lerContabilidade(folha);
    if (!c) throw new ErroApp("A folha Dados não tem os cabeçalhos Cod. Centro de custo, Cod. Conta, Data e Movimento.");
    if (!c.estrutura.size) throw new ErroApp("A folha Dados não tem movimentos de estrutura.");
    const r = await importarContabilidadeBD(c, s.colaborador.id);
    const meses = [...c.estrutura.keys()].sort();
    return `Estrutura: ${euro([...c.estrutura.values()].reduce((t, v) => t + v, 0))}, de ${meses[0].slice(0, 7)} a ${meses.at(-1)!.slice(0, 7)}. Obra indicada em ${c.faturas.length} faturas de venda.${ligados(r.ligados)}${semObras(r.desconhecidas)}`;
  });
}
