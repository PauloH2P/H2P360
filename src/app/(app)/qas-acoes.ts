"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigir } from "@/lib/auth";
import { mensagemErro } from "@/lib/dados/erros";
import { apagarFormacaoBD, guardarFormacaoBD, marcarFeriasBD, retirarFeriasBD } from "@/lib/dados/qas";
import { diasUteis } from "@/lib/ferias";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { registarEvento } from "@/lib/seguranca/registo";
import { dataOpc, decimalOpc, lerForm, textoObrig, textoOpc, uuid, uuidOpc } from "@/lib/validacao";
import type { Resultado } from "./acoes";

async function limiteEscrita(colaboradorId: string): Promise<Resultado | null> {
  if (await dentroDoLimite(`escrita:${colaboradorId}`, 60, 60)) return null;
  await registarEvento("limite_excedido", "aviso", { colaboradorId, detalhe: { acao: "escrita" } });
  return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
}

const dataObrig = (msg: string) => dataOpc.refine((d): d is string => d !== null, msg);
const periodo = { data_inicio: dataObrig("Indique a data de início."), data_fim: dataObrig("Indique a data de fim.") };
const FIM = { message: "A data de fim é anterior à de início." };

/** Trabalhadores escolhidos (caixas "ids"), sem repetidos. */
function escolhidos(fd: FormData): string[] | { erro: string } {
  const ids = [...new Set(fd.getAll("ids").map(String))];
  if (!ids.length) return { erro: "Escolha pelo menos um trabalhador." };
  if (ids.length > 500 || !ids.every((i) => z.guid().safeParse(i).success)) return { erro: "Seleção inválida." };
  return ids;
}
const pessoas = (n: number) => `${n} ${n === 1 ? "trabalhador" : "trabalhadores"}`;

// ---------- Férias ----------

const esquemaFerias = z.object({ ...periodo, notas: textoOpc(300) }).refine((f) => f.data_fim >= f.data_inicio, FIM)
  .refine((f) => Date.parse(f.data_fim) - Date.parse(f.data_inicio) <= 92 * 864e5, { message: "O período tem mais de 3 meses. Confirme as datas." });

export async function marcarFerias(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("ferias", "criar");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaFerias, fd);
  if (!v.ok) return { erro: v.erro };
  const ids = escolhidos(fd);
  if ("erro" in ids) return ids;
  try {
    await marcarFeriasBD(ids, v.dados, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/ferias");
  const n = diasUteis(v.dados.data_inicio, v.dados.data_fim);
  return { ok: `Férias marcadas a ${pessoas(ids.length)}: ${n} ${n === 1 ? "dia útil" : "dias úteis"}.` };
}

export async function retirarFerias(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("ferias", "editar");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(z.object({ id: uuid }), fd);
  if (!v.ok) return { erro: v.erro };
  try {
    await retirarFeriasBD(v.dados.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/ferias");
  return { ok: "Férias retiradas." };
}

// ---------- Formações ----------

const esquemaFormacao = z.object({
  id: uuidOpc,
  nome: textoObrig(200, "Indique o nome da formação."),
  ...periodo,
  horas: decimalOpc(0.25, 2000, 2, "N.º de horas").refine((h): h is number => h !== null, "Indique o número de horas."),
  formador: textoObrig(200, "Indique quem deu a formação."),
  certificado: z.enum(["sim", "nao"], { error: "Indique se tem certificado." }).transform((c) => c === "sim"),
  notas: textoOpc(1000),
}).refine((f) => f.data_fim >= f.data_inicio, FIM);

export async function guardarFormacao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("formacoes", fd.get("id") ? "editar" : "criar");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaFormacao, fd);
  if (!v.ok) return { erro: v.erro };
  const ids = escolhidos(fd);
  if ("erro" in ids) return ids;
  const { id, ...d } = v.dados;
  try {
    await guardarFormacaoBD(id, d, ids, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/formacoes");
  return { ok: `Formação ${id ? "atualizada" : "registada"} com ${pessoas(ids.length)}.` };
}

export async function apagarFormacao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("formacoes", "editar");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(z.object({ id: uuid }), fd);
  if (!v.ok) return { erro: v.erro };
  await apagarFormacaoBD(v.dados.id);
  revalidatePath("/formacoes");
  return { ok: "Formação apagada." };
}
