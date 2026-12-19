"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigir, getSessao } from "@/lib/auth";
import { CODIGOS_PERFIL, podeTodos } from "@/lib/permissoes";
import { terminarSessaoAtual } from "@/lib/seguranca/sessao";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { mensagemErro } from "@/lib/dados/erros";
import { guardarColaboradorBD } from "@/lib/dados/colaboradores";
import { atualizarFerramenta, criarFerramenta, movimentarFerramentaBD } from "@/lib/dados/ferramentas";
import { atualizarViatura, criarViatura, registarEventoBD, trocarViaturaBD } from "@/lib/dados/viaturas";
import { ESTADOS } from "@/lib/tipos";
import { ESTADOS_VIATURA, TIPOS_EVENTO } from "@/lib/frota";
import { dataOpc, emailOpc, enumDe, euroOpc, kmOpc, lerForm, textoObrig, textoOpc, uuid, uuidOpc } from "@/lib/validacao";

export type Resultado = { ok?: string; erro?: string };

/** Limite geral para ações de escrita: 60 por minuto por pessoa. */
async function limiteEscrita(colaboradorId: string): Promise<Resultado | null> {
  if (await dentroDoLimite(`escrita:${colaboradorId}`, 60, 60)) return null;
  await registarEvento("limite_excedido", "aviso", { colaboradorId, detalhe: { acao: "escrita" } });
  return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
}

export async function sair() {
  const s = await getSessao().catch(() => null);
  await terminarSessaoAtual();
  if (s) await registarEvento("logout", "info", { colaboradorId: s.colaborador.id, email: s.colaborador.email });
  redirect("/login");
}

// ---------- Ferramentas ----------

const esquemaMovimento = z.object({ ferramenta_id: uuid, para: uuidOpc, notas: textoOpc(500) });

/** Transferir / atribuir / devolver uma ferramenta. "" = armazém. */
export async function movimentarFerramenta(_: Resultado, formData: FormData): Promise<Resultado> {
  // O âmbito (todas ou só as que tem consigo) é verificado em movimentarFerramentaBD.
  const s = await exigir("equipamentos", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaMovimento, formData);
  if (!v.ok) return { erro: v.erro };
  try {
    await movimentarFerramentaBD(s, v.dados.ferramenta_id, v.dados.para, v.dados.notas);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/ferramentas");
  return { ok: "Movimento registado." };
}

const esquemaFerramenta = z.object({
  id: uuidOpc,
  nome: textoObrig(200, "O nome é obrigatório."),
  n_inventario: textoOpc(50),
  marca: textoOpc(100),
  categoria: textoOpc(100).transform((c) => c?.toUpperCase() ?? null),
  n_serie: textoOpc(100),
  ref_produto: textoOpc(100),
  garantia: textoOpc(100),
  data_compra: dataOpc,
  notas: textoOpc(2000),
  estado: enumDe(Object.keys(ESTADOS) as [string, ...string[]], "ativa"),
});

export async function guardarFerramenta(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("equipamentos", formData.get("id") ? "editar" : "criar");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaFerramenta, formData);
  if (!v.ok) return { erro: v.erro };
  const { id, ...dados } = v.dados;
  let novo: string;
  try {
    if (id) {
      await atualizarFerramenta(id, dados);
      revalidatePath(`/ferramentas/${id}`);
      return { ok: "Ferramenta atualizada." };
    }
    novo = await criarFerramenta(dados, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "ferramenta com esse n.º de inventário") };
  }
  redirect(`/ferramentas/${novo}`);
}

// ---------- Colaboradores ----------

const esquemaColaborador = z.object({
  id: uuidOpc,
  nome: textoObrig(150, "O nome é obrigatório."),
  email: emailOpc,
  telefone: z.preprocess((v) => (typeof v === "string" ? v.trim() : v),
    z.string().max(30).regex(/^[0-9 +()-]*$/, "Telefone inválido.")).transform((t) => t || null),
  perfil: enumDe(CODIGOS_PERFIL, "COLABORADOR"),
  ativo: z.preprocess((v) => v !== "nao", z.boolean()),
});

export async function guardarColaborador(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("utilizadores", "gerir");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaColaborador, formData);
  if (!v.ok) return { erro: v.erro };
  const { id, ...dados } = v.dados;
  if (id === s.colaborador.id && (dados.perfil !== s.colaborador.perfil || !dados.ativo)) {
    return { erro: "Não pode alterar o seu próprio perfil nem desativar-se." };
  }
  try {
    await guardarColaboradorBD(id, dados);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "colaborador com esse email") };
  }
  revalidatePath("/colaboradores");
  return { ok: id ? "Colaborador atualizado." : "Colaborador adicionado." };
}

// ---------- Frota ----------

const esquemaEvento = z.object({
  viatura_id: uuid,
  tipo: enumDe(Object.keys(TIPOS_EVENTO) as [string, ...string[]], "km"),
  data: dataOpc,
  km: kmOpc,
  custo: euroOpc,
  descricao: textoOpc(1000),
}).refine((e) => e.tipo !== "km" || e.km != null, { message: "Indique os km." })
  .refine((e) => !e.data || e.data <= new Date(Date.now() + 86400000).toISOString().slice(0, 10), { message: "A data não pode ser no futuro." });

export async function registarEventoViatura(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("frota", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaEvento, formData);
  if (!v.ok) return { erro: v.erro };
  const d = v.dados;
  try {
    await registarEventoBD(s, {
      viaturaId: d.viatura_id, tipo: d.tipo, data: d.data, km: d.km, custo: d.custo, descricao: d.descricao,
    });
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/viaturas");
  revalidatePath(`/viaturas/${d.viatura_id}`);
  return { ok: "Registado. Obrigado!" };
}

const LOCAIS = ["Escritório", "Oficina", "Armazém"] as const;
const esquemaTroca = z.object({
  viatura_id: uuid,
  destino: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(1, "Indique o colaborador ou o local.").max(60)),
  km: kmOpc,
  notas: textoOpc(500),
});

export async function trocarViatura(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("frota", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaTroca, formData);
  if (!v.ok) return { erro: v.erro };
  const d = v.dados;
  const local = d.destino.startsWith("local:") ? d.destino.slice(6) : null;
  if (local && !(LOCAIS as readonly string[]).includes(local)) return { erro: "Local inválido." };
  const para = local ? null : uuid.safeParse(d.destino);
  if (para && !para.success) return { erro: "Colaborador de destino inválido." };
  try {
    await trocarViaturaBD(s, {
      viaturaId: d.viatura_id, para: para ? para.data : null, local, km: d.km, notas: d.notas,
    });
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/viaturas");
  revalidatePath(`/viaturas/${d.viatura_id}`);
  // O colaborador deixa de ter acesso à viatura que passou: volta à lista.
  if (!podeTodos(s, "frota", "ver")) redirect("/viaturas");
  return { ok: "Troca registada." };
}

const esquemaViatura = z.object({
  id: uuidOpc,
  matricula: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
    z.string().min(1, "A matrícula é obrigatória.").max(15).regex(/^[A-Z0-9 -]+$/, "Matrícula inválida.")),
  marca: textoOpc(60),
  modelo: textoOpc(100),
  data_matricula: dataOpc,
  mes_iuc: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(12, "Mês inválido.").nullable()),
  data_aquisicao: dataOpc,
  km_aquisicao: kmOpc,
  km_atual: kmOpc,
  km_proxima_revisao: kmOpc,
  data_proxima_ipo: dataOpc,
  data_seguro: dataOpc,
  estado: enumDe(Object.keys(ESTADOS_VIATURA) as [string, ...string[]], "ativa"),
  notas: textoOpc(2000),
});

export async function guardarViatura(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("frota", formData.get("id") ? "editar" : "criar");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaViatura, formData);
  if (!v.ok) return { erro: v.erro };
  const { id, ...dados } = v.dados;
  let novo: string;
  try {
    if (id) {
      await atualizarViatura(id, dados);
      revalidatePath(`/viaturas/${id}`);
      return { ok: "Viatura atualizada." };
    }
    novo = await criarViatura(dados);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "viatura com essa matrícula") };
  }
  redirect(`/viaturas/${novo}`);
}
