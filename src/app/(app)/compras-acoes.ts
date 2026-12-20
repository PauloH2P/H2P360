"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigir } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { mensagemErro } from "@/lib/dados/erros";
import {
  adicionarLinhaBD, apagarGuiaBD, atualizarEncomendaBD, criarEncomendaBD, guardarArtigoBD, guardarFamiliaBD, guardarFornecedorBD,
  mudarEstadoBD, registarFaturaBD, registarGuiaBD, removerLinhaBD,
} from "@/lib/dados/compras";
import {
  CONFIGURACOES, apagarUnidadeBD, eChaveConfig, guardarConfiguracaoBD, guardarMoradaBD, guardarUnidadeBD,
} from "@/lib/dados/tabelas";
import { dataOpc, decimalOpc, emailOpc, lerForm, nifOpc, textoObrig, textoOpc, uuid, uuidOpc } from "@/lib/validacao";
import type { Resultado } from "./acoes";

async function limite(colaboradorId: string): Promise<Resultado | null> {
  if (await dentroDoLimite(`escrita:${colaboradorId}`, 60, 60)) return null;
  await registarEvento("limite_excedido", "aviso", { colaboradorId, detalhe: { acao: "escrita" } });
  return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
}

const telefone = z.preprocess((v) => (typeof v === "string" ? v.trim() : v),
  z.string().max(30).regex(/^[0-9 +()-]*$/, "Telefone inválido.")).transform((t) => t || null);
const simNao = z.preprocess((v) => v === "sim" || v === "on", z.boolean());
const ativoSel = z.preprocess((v) => v !== "nao", z.boolean());
/** Unidade: código da tabela unidades_medida (a base de dados confirma que existe). */
const unidade = z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : "un"),
  z.string().regex(/^[A-Za-z0-9²³]{1,10}$/, "Unidade inválida."));
const codigoPostal = z.preprocess((v) => (typeof v === "string" ? v.trim() : v) || null,
  z.string().regex(/^[0-9]{4}-[0-9]{3}$/, "Código postal: 0000-000.").nullable());

// ---------- Famílias ----------

const esquemaFamilia = z.object({
  codigo: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
    z.string().regex(/^[A-Z0-9][A-Z0-9_.-]{0,19}$/, "Código: letras, números, - _ . (máx. 20).")),
  nome: textoObrig(100, "O nome é obrigatório."),
  ativa: z.preprocess((v) => v !== "nao", z.boolean()),
});

export async function guardarFamilia(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("encomendas", "editar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaFamilia, fd);
  if (!v.ok) return { erro: v.erro };
  try {
    await guardarFamiliaBD(v.dados);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/artigos");
  revalidatePath("/familias");
  return { ok: "Família guardada." };
}

// ---------- Fornecedores ----------

const esquemaFornecedor = z.object({
  id: uuidOpc,
  codigo_erp: textoOpc(30),
  nome: textoObrig(200, "O nome é obrigatório."),
  nif: nifOpc,
  email: emailOpc,
  telemovel: telefone,
  telefone,
  contacto: textoOpc(100),
  morada: textoOpc(300),
  codigo_postal: z.preprocess((v) => (typeof v === "string" ? v.trim() : v) || null,
    z.string().regex(/^[0-9]{4}-[0-9]{3}$/, "Código postal: 0000-000.").nullable()),
  localidade: textoOpc(100),
  condicoes_pagamento: textoOpc(100),
  ativo: z.preprocess((v) => v !== "nao", z.boolean()),
  notas: textoOpc(2000),
}).refine((f) => !f.ativo || f.email, { message: "Um fornecedor ativo precisa de email (para os pedidos de cotação)." });

export async function guardarFornecedor(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("encomendas", fd.get("id") ? "editar" : "criar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaFornecedor, fd);
  if (!v.ok) return { erro: v.erro };
  const familias = fd.getAll("familias").filter((x): x is string => typeof x === "string" && /^[A-Z0-9_.-]{1,20}$/.test(x));
  const { id, ...dados } = v.dados;
  let novo: string;
  try {
    novo = await guardarFornecedorBD(id, { ...dados, familias });
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "fornecedor com esse NIF ou código") };
  }
  revalidatePath("/fornecedores");
  if (id) return { ok: "Fornecedor atualizado." };
  redirect(`/fornecedores/${novo}`);
}

// ---------- Artigos ----------

const esquemaArtigo = z.object({
  id: uuidOpc,
  referencia: textoObrig(50, "A referência é obrigatória."),
  designacao: textoObrig(300, "A designação é obrigatória."),
  familia_codigo: textoOpc(20),
  unidade,
  marca: textoOpc(100),
  preco_custo: decimalOpc(0, 1_000_000, 4, "Preço de custo"),
  preco1: decimalOpc(0, 1_000_000, 4, "Preço 1"),
  preco2: decimalOpc(0, 1_000_000, 4, "Preço 2"),
  preco3: decimalOpc(0, 1_000_000, 4, "Preço 3"),
  visivel_app: simNao,
  ativo: z.preprocess((v) => v !== "nao", z.boolean()),
});

export async function guardarArtigo(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("encomendas", fd.get("id") ? "editar" : "criar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaArtigo, fd);
  if (!v.ok) return { erro: v.erro };
  const { id, ...dados } = v.dados;
  let novo: string;
  try {
    novo = await guardarArtigoBD(id, dados);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "artigo com essa referência") };
  }
  revalidatePath("/artigos");
  if (id) return { ok: "Artigo atualizado." };
  redirect(`/artigos/${novo}`);
}

// ---------- Encomendas ----------

const esquemaCabecalho = z.object({
  id: uuidOpc,
  obra_id: uuidOpc,
  fornecedor_id: z.preprocess((v) => v || undefined, z.guid("Escolha o fornecedor.")),
  data: dataOpc,
  data_entrega_prevista: dataOpc,
  local_entrega: textoOpc(300),
  contacto_obra: textoOpc(150),
  condicoes: textoOpc(1000),
  notas: textoOpc(2000),
}).refine((e) => !e.data || !e.data_entrega_prevista || e.data_entrega_prevista >= e.data, { message: "A entrega prevista não pode ser antes da data da encomenda." });

export async function guardarEncomenda(_: Resultado, fd: FormData): Promise<Resultado> {
  const editar = !!fd.get("id");
  const s = await exigir("encomendas", editar ? "editar" : "criar", "proprio");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaCabecalho, fd);
  if (!v.ok) return { erro: v.erro };
  const { id, ...d } = v.dados;
  let novo: string;
  try {
    if (id) {
      await atualizarEncomendaBD(s, id, d);
      revalidatePath(`/encomendas/${id}`);
      return { ok: "Encomenda atualizada." };
    }
    novo = await criarEncomendaBD(s, d);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/encomendas");
  redirect(`/encomendas/${novo}`);
}

const esquemaLinha = z.object({
  encomenda_id: uuid,
  artigo_id: uuidOpc,
  descricao: textoOpc(500),
  unidade,
  quantidade: decimalOpc(0.001, 10_000_000, 3, "Quantidade").refine((q) => q !== null, "Indique a quantidade."),
  preco_unitario: decimalOpc(0, 1_000_000, 4, "Preço"),
  desconto_pct: decimalOpc(0, 100, 2, "Desconto"),
});

async function acaoEncomenda(fd: FormData, fn: (s: Awaited<ReturnType<typeof exigir>>, id: string) => Promise<void>, ok: string): Promise<Resultado> {
  const s = await exigir("encomendas", "editar", "proprio");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const id = uuid.safeParse(fd.get("encomenda_id"));
  if (!id.success) return { erro: "Encomenda inválida." };
  try {
    await fn(s, id.data);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath(`/encomendas/${id.data}`);
  revalidatePath("/encomendas");
  return { ok };
}

export async function adicionarLinha(_: Resultado, fd: FormData): Promise<Resultado> {
  const v = lerForm(esquemaLinha, fd);
  if (!v.ok) return { erro: v.erro };
  const d = v.dados;
  const linha = { artigo_id: d.artigo_id, descricao: d.descricao, unidade: d.unidade, quantidade: d.quantidade!, preco_unitario: d.preco_unitario, desconto_pct: d.desconto_pct };
  return acaoEncomenda(fd, (s, id) => adicionarLinhaBD(s, id, linha), "Linha acrescentada.");
}

export async function removerLinha(_: Resultado, fd: FormData): Promise<Resultado> {
  const l = uuid.safeParse(fd.get("linha_id"));
  if (!l.success) return { erro: "Linha inválida." };
  return acaoEncomenda(fd, (s, id) => removerLinhaBD(s, id, l.data), "Linha removida.");
}

export async function mudarEstadoEncomenda(_: Resultado, fd: FormData): Promise<Resultado> {
  const p = z.enum(["enviada", "anulada", "rascunho"]).safeParse(fd.get("para"));
  if (!p.success) return { erro: "Opção inválida." };
  if (p.data === "anulada") {
    const s = await exigir("encomendas", "anular", "proprio");
    if (!pode(s, "encomendas", "anular")) return { erro: "Sem permissão para anular." };
  }
  const msg = { enviada: "Marcada como enviada.", anulada: "Encomenda anulada.", rascunho: "Voltou a rascunho." }[p.data];
  return acaoEncomenda(fd, (s, id) => mudarEstadoBD(s, id, p.data), msg);
}

const esquemaGuia = z.object({ numero_guia: textoObrig(50, "Indique o n.º da guia."), data: dataOpc, notas: textoOpc(500) });

export async function registarGuia(_: Resultado, fd: FormData): Promise<Resultado> {
  const v = lerForm(esquemaGuia, fd);
  if (!v.ok) return { erro: v.erro };
  const quantidades = new Map<string, number>();
  const q = decimalOpc(0, 10_000_000, 3, "Quantidade");
  for (const [k, val] of fd.entries()) {
    const m = k.match(/^q_([0-9a-f-]{36})$/);
    if (!m) continue;
    const n = q.safeParse(val);
    if (!n.success) return { erro: n.error.issues[0]?.message ?? "Quantidade inválida." };
    if (n.data) quantidades.set(m[1], n.data);
  }
  return acaoEncomenda(fd, (s, id) => registarGuiaBD(s, id, v.dados, quantidades), "Guia de entrada registada.");
}

export async function apagarGuia(_: Resultado, fd: FormData): Promise<Resultado> {
  const g = uuid.safeParse(fd.get("guia_id"));
  if (!g.success) return { erro: "Guia inválida." };
  return acaoEncomenda(fd, (s, id) => apagarGuiaBD(s, id, g.data), "Guia apagada.");
}

const esquemaFatura = z.object({
  numero: textoObrig(50, "Indique o n.º da fatura."),
  data: dataOpc.refine((d) => d !== null, "Indique a data da fatura."),
  valor: decimalOpc(0, 100_000_000, 2, "Valor").refine((n) => n !== null, "Indique o valor."),
  notas: textoOpc(500),
});

export async function registarFatura(_: Resultado, fd: FormData): Promise<Resultado> {
  const v = lerForm(esquemaFatura, fd);
  if (!v.ok) return { erro: v.erro };
  const f = { numero: v.dados.numero, data: v.dados.data!, valor: v.dados.valor!, notas: v.dados.notas };
  return acaoEncomenda(fd, (s, id) => registarFaturaBD(s, id, f), "Fatura registada.");
}

// ---------- Unidades de medida ----------

const esquemaUnidade = z.object({
  codigo: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().regex(/^[A-Za-z0-9²³]{1,10}$/, "Código: letras e números (máx. 10).")),
  designacao: textoObrig(60, "A designação é obrigatória."),
});

export async function guardarUnidade(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("encomendas", "editar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaUnidade, fd);
  if (!v.ok) return { erro: v.erro };
  try {
    await guardarUnidadeBD(v.dados);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/unidades-medida");
  return { ok: "Unidade guardada." };
}

export async function apagarUnidade(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("encomendas", "editar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const codigo = String(fd.get("codigo") ?? "");
  try {
    await apagarUnidadeBD(codigo);
  } catch (e) {
    return { erro: mensagemErro(e).replace("o registo está a ser usado noutro sítio", "há artigos ou linhas com esta unidade") };
  }
  revalidatePath("/unidades-medida");
  return { ok: "Unidade apagada." };
}

// ---------- Moradas de carga/descarga ----------

const esquemaMorada = z.object({
  id: uuidOpc,
  descricao: textoObrig(120, "A descrição é obrigatória."),
  morada: textoOpc(300),
  localidade: textoOpc(100),
  codigo_postal: codigoPostal,
  distrito: textoOpc(60),
  contacto: textoOpc(100),
  telemovel: telefone,
  email: emailOpc,
  codigo_pais: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toUpperCase() : "PT"), z.string().regex(/^[A-Z]{2}$/, "Código do país: 2 letras (ex.: PT).")),
  pais: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : "Portugal"), z.string().max(60)),
  observacoes: textoOpc(2000),
  obra_id: uuidOpc,
  ativo: ativoSel,
});

export async function guardarMorada(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("encomendas", fd.get("id") ? "editar" : "criar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaMorada, fd);
  if (!v.ok) return { erro: v.erro };
  const { id, ...d } = v.dados;
  let novo: string;
  try {
    novo = await guardarMoradaBD(id, d);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/moradas");
  if (id) return { ok: "Morada guardada." };
  redirect(`/moradas/${novo}`);
}

// ---------- Configurações ----------

export async function guardarConfiguracao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("utilizadores", "gerir");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const chave = fd.get("chave");
  if (!eChaveConfig(chave)) return { erro: "Configuração desconhecida." };
  const bruto = String(fd.get("valor") ?? "").trim();
  const limpar = fd.get("limpar") === "sim";
  // Num segredo, campo vazio = manter o atual (o valor nunca é mostrado).
  if (CONFIGURACOES[chave].segredo && !bruto && !limpar) return { erro: "Escreva a nova chave, ou use Remover." };
  if (bruto.length > 500) return { erro: "Valor demasiado longo." };
  try {
    await guardarConfiguracaoBD(chave, limpar ? null : bruto || null, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  await registarEvento("configuracao_alterada", "info", { colaboradorId: s.colaborador.id, email: s.colaborador.email, detalhe: { chave, removida: limpar } });
  revalidatePath("/configuracoes");
  return { ok: limpar ? "Removida." : "Guardada." };
}
