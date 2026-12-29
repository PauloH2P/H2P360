"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigir } from "@/lib/auth";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { mensagemErro } from "@/lib/dados/erros";
import { guardarArtigoBD, guardarFamiliaBD, guardarFornecedorBD, marcarTiposFornecedoresBD } from "@/lib/dados/compras";
import {
  CONFIGURACOES, apagarUnidadeBD, eChaveConfig, guardarConfiguracaoBD, guardarMoradaBD, guardarUnidadeBD,
} from "@/lib/dados/tabelas";
import { lerTiposFornecedor } from "@/lib/compras";
import { decimalOpc, emailOpc, lerForm, nifOpc, textoObrig, textoOpc, uuidOpc } from "@/lib/validacao";
import { caminhoNaBiblioteca } from "@/lib/sharepoint";
import { existePasta, sharepointConfigurado } from "@/lib/dados/sharepoint";
import { enderecoTOConline } from "@/lib/toconline";
import { env } from "@/lib/env";
import { guardarEmailPadraoBD } from "@/lib/dados/emails";
import { eCodigoEmail } from "@/lib/emails";
import { MAX_BYTES_ARTIGOS, lerListaArtigos, type ErroLista } from "@/lib/artigos-excel";
import { apagarPrecoBD, guardarPrecoBD, importarListaFornecedorBD, importarListaGeralBD, precosDoFornecedor } from "@/lib/dados/precos";
import { lerFolha } from "@/lib/leitura-ficheiro";
import { podeAlgumDoc, podeTodos } from "@/lib/permissoes";
import { getSessao } from "@/lib/auth";
import { sql } from "@/lib/db";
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
  const s = await exigir("familias", "editar");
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
  const s = await exigir("fornecedores", fd.get("id") ? "editar" : "criar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaFornecedor, fd);
  if (!v.ok) return { erro: v.erro };
  const familias = fd.getAll("familias").filter((x): x is string => typeof x === "string" && /^[A-Z0-9_.-]{1,20}$/.test(x));
  const { id, ...dados } = v.dados;
  let novo: string;
  try {
    novo = await guardarFornecedorBD(id, { ...dados, tipos: lerTiposFornecedor(fd.getAll("tipos")), familias });
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "fornecedor com esse NIF ou código") };
  }
  revalidatePath("/fornecedores");
  if (id) return { ok: "Fornecedor atualizado." };
  redirect(`/fornecedores/${novo}`);
}

/** Lista de fornecedores: acrescenta ou retira tipos aos marcados. */
export async function marcarTiposFornecedores(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("fornecedores", "editar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const ids = z.array(z.uuid()).max(1000).safeParse([...new Set(fd.getAll("ids"))]);
  if (!ids.success) return { erro: "Seleção inválida." };
  if (!ids.data.length) return { erro: "Marque pelo menos um fornecedor na lista." };
  const tipos = lerTiposFornecedor(fd.getAll("tipos"));
  if (!tipos.length) return { erro: "Escolha pelo menos um tipo." };
  let n: number;
  try {
    n = await marcarTiposFornecedoresBD(ids.data, tipos, fd.get("modo") === "retirar");
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/fornecedores");
  return { ok: `${n} ${n === 1 ? "fornecedor atualizado" : "fornecedores atualizados"}.` };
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
  const s = await exigir("artigos", fd.get("id") ? "editar" : "criar");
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

// ---------- Preços por fornecedor ----------

const esquemaPreco = z.object({
  artigo_id: z.preprocess((v) => v || undefined, z.guid("Escolha o artigo da lista.")),
  fornecedor_id: z.preprocess((v) => v || undefined, z.guid("Escolha o fornecedor da lista.")),
  referencia_fornecedor: textoOpc(50),
  preco: decimalOpc(0, 1_000_000, 4, "Preço").refine((p) => !!p, "Indique o preço."),
  desconto_pct: decimalOpc(0, 100, 2, "Desconto"),
});

const mostrarPrecos = (artigoId: string, fornecedorId: string) => {
  revalidatePath("/artigos");
  revalidatePath(`/artigos/${artigoId}`);
  revalidatePath(`/fornecedores/${fornecedorId}`, "layout");
};

export async function guardarPreco(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("fornecedores", "editar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaPreco, fd);
  if (!v.ok) return { erro: v.erro };
  try {
    await guardarPrecoBD({ ...v.dados, preco: v.dados.preco!, desconto_pct: v.dados.desconto_pct ?? 0 }, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  mostrarPrecos(v.dados.artigo_id, v.dados.fornecedor_id);
  return { ok: "Preço guardado." };
}

export async function apagarPreco(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("fornecedores", "editar");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaPreco.pick({ artigo_id: true, fornecedor_id: true }), fd);
  if (!v.ok) return { erro: v.erro };
  try {
    await apagarPrecoBD(v.dados.artigo_id, v.dados.fornecedor_id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  mostrarPrecos(v.dados.artigo_id, v.dados.fornecedor_id);
  return { ok: "Preço removido." };
}

export type PrecosDoc = { artigo_id: string; referencia_fornecedor: string | null; preco: number; desconto_pct: number }[];
/** Preços do fornecedor escolhido no ecrã de novo documento. */
export async function precosParaDocumento(fornecedorId: string): Promise<PrecosDoc> {
  const s = await getSessao();
  if (!podeAlgumDoc(s, "criar") || !podeTodos(s, "fornecedores", "ver") || !z.guid().safeParse(fornecedorId).success) return [];
  const p = await precosDoFornecedor(sql, fornecedorId);
  return p.lista;
}

// ---------- Listas de artigos em Excel ----------

export type ResultadoLista = { erro: string } | {
  gravado: boolean; novos: string[]; n_novos: number; atualizados: number; iguais: number; sem_preco: number; precos_novos: number; erros: ErroLista[]; n_erros: number;
};

/** Lê o Excel e diz o que vai mudar; só grava com gravar=sim. Com fornecedor_id é a lista desse fornecedor, senão a lista geral. */
export async function importarArtigos(fd: FormData): Promise<ResultadoLista> {
  const fornecedor = uuidOpc.safeParse(fd.get("fornecedor_id"));
  if (!fornecedor.success) return { erro: "Fornecedor inválido." };
  const s = await exigir(fornecedor.data ? "fornecedores" : "artigos", "editar");
  if (!fornecedor.data && !podeTodos(s, "artigos", "criar")) return { erro: "Não tem permissão para criar artigos." };
  const lim = await limite(s.colaborador.id);
  if (lim) return { erro: lim.erro! };
  const f = fd.get("ficheiro");
  if (!(f instanceof File) || !f.size) return { erro: "Escolha o ficheiro Excel." };
  if (f.size > MAX_BYTES_ARTIGOS) return { erro: "O ficheiro tem mais de 4 MB." };
  const folha = await lerFolha(f);
  if ("erro" in folha) return folha;
  const l = lerListaArtigos(folha.folha, fornecedor.data ? "fornecedor" : "geral");
  if (l.erro) return { erro: l.erro };
  const gravar = fd.get("gravar") === "sim";
  const familia = textoOpc(20).safeParse(fd.get("familia"));
  const resumo = (novos: { referencia: string; designacao: string }[], r: { atualizados: number; iguais: number; sem_preco: number; precos_novos: number; erros: ErroLista[] }) => ({
    ...r, gravado: gravar, novos: novos.slice(0, 50).map((a) => `${a.referencia} · ${a.designacao}`), n_novos: novos.length, erros: r.erros.slice(0, 50), n_erros: r.erros.length,
  });
  let res: ResultadoLista;
  try {
    if (fornecedor.data) {
      const p = await importarListaFornecedorBD(fornecedor.data, l.linhas, {
        gravar, familiaNovos: familia.success ? familia.data : null, podeCriar: podeTodos(s, "artigos", "criar"), por: s.colaborador.id,
      });
      res = resumo(p.artigos, { atualizados: p.alterados.length, iguais: p.iguais, sem_preco: p.semPreco, precos_novos: p.novos.length, erros: p.erros });
    } else {
      const p = await importarListaGeralBD(l.linhas, gravar);
      res = resumo(p.novos, { atualizados: p.alterados.length, iguais: p.iguais, sem_preco: 0, precos_novos: 0, erros: p.erros });
    }
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  if (gravar) {
    await registarEvento("artigos_importados", "info", { colaboradorId: s.colaborador.id, detalhe: { fornecedor: fornecedor.data, novos: res.n_novos, atualizados: res.atualizados, precos_novos: res.precos_novos } });
    revalidatePath("/artigos", "layout");
    revalidatePath("/fornecedores", "layout");
  }
  return res;
}

// ---------- Unidades de medida ----------

const esquemaUnidade = z.object({
  codigo: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().regex(/^[A-Za-z0-9²³]{1,10}$/, "Código: letras e números (máx. 10).")),
  designacao: textoObrig(60, "A designação é obrigatória."),
});

export async function guardarUnidade(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("unidades_medida", "gerir");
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
  const s = await exigir("unidades_medida", "gerir");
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
  const s = await exigir("moradas", fd.get("id") ? "editar" : "criar");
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

// ---------- Emails padrão ----------

export async function guardarEmailPadrao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("emails_padrao", "gerir");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const codigo = fd.get("codigo");
  if (!eCodigoEmail(codigo)) return { erro: "Email desconhecido." };
  const v = lerForm(z.object({ assunto: textoObrig(200, "O assunto é obrigatório."), corpo: textoObrig(5000, "O texto é obrigatório.") }), fd);
  if (!v.ok) return { erro: v.erro };
  try {
    await guardarEmailPadraoBD({ codigo, ...v.dados }, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/emails-padrao");
  return { ok: "Email guardado." };
}

// ---------- Configurações ----------

export async function guardarConfiguracao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("configuracoes", "gerir");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const chave = fd.get("chave");
  if (!eChaveConfig(chave)) return { erro: "Configuração desconhecida." };
  const bruto = String(fd.get("valor") ?? "").trim();
  const limpar = fd.get("limpar") === "sim";
  // Num segredo, campo vazio = manter o atual (o valor nunca é mostrado).
  if (CONFIGURACOES[chave].segredo && !bruto && !limpar) return { erro: "Escreva a nova chave, ou use Remover." };
  if (bruto.length > 500) return { erro: "Valor demasiado longo." };
  // Apanha o engano de colar o nome do campo ou uma frase em vez da chave.
  if (CONFIGURACOES[chave].segredo && /\s/.test(bruto)) return { erro: "Isto não parece uma chave: tem espaços. Copie só a chave e cole outra vez." };
  if (chave.startsWith("pasta_") && bruto) {
    const caminho = caminhoNaBiblioteca(bruto);
    if (!caminho) return { erro: "Indique uma pasta do site GESTAO: o link, o caminho C:\\… ou, por exemplo, 2_PRODUCAO/2.1_IE." };
    // Se o SharePoint não responder, guarda-se na mesma.
    const existe = await sharepointConfigurado().then((l) => (l ? existePasta(caminho) : true)).catch(() => true);
    if (!existe) return { erro: `A pasta «${caminho}» não existe no site GESTAO.` };
  }
  if (chave.startsWith("impressao_email") && bruto && !z.email().safeParse(bruto).success) return { erro: "Email inválido." };
  if ((chave === "toconline_oauth_url" || chave === "toconline_api_url") && bruto && !enderecoTOConline(bruto, env().TOCONLINE_URL_TESTE)) {
    return { erro: "O endereço tem de começar por https:// e ser de toconline.pt." };
  }
  try {
    await guardarConfiguracaoBD(chave, limpar ? null : bruto || null, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  await registarEvento("configuracao_alterada", "info", { colaboradorId: s.colaborador.id, email: s.colaborador.email, detalhe: { chave, removida: limpar } });
  revalidatePath("/configuracoes");
  return { ok: limpar ? "Removida." : "Guardada." };
}
