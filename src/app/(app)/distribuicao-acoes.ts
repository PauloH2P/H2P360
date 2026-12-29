"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigir } from "@/lib/auth";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { mensagemErro } from "@/lib/dados/erros";
import { alocarBD, moverBD, retirarBD } from "@/lib/dados/distribuicao";
import { uuid } from "@/lib/validacao";
import type { Resultado } from "./acoes";

const dia = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/, "Data inválida.").refine((s) => !Number.isNaN(Date.parse(s)), "Data inválida.");
const ids = z.array(uuid).min(1).max(7);
const esquema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("alocar"), obra: uuid, pessoas: z.array(uuid).max(60), empresas: z.array(uuid).max(20), dias: z.array(dia).min(1).max(7) })
    .refine((d) => d.pessoas.length + d.empresas.length > 0, "Escolha um funcionário ou uma empresa."),
  z.object({ tipo: z.literal("mover"), ids, obra: uuid, desvio: z.number().int().min(-400).max(400) }),
  z.object({ tipo: z.literal("retirar"), ids }),
]);
export type MudancaDistribuicao = z.input<typeof esquema>;

/** Uma mudança na grelha: pôr, mover ou tirar funcionários ou empresas. A permissão confirma-se obra a obra, dentro da transação. */
export async function mudarDistribuicao(m: MudancaDistribuicao): Promise<Resultado> {
  const s = await exigir("distribuicao", "editar", "proprio");
  if (!(await dentroDoLimite(`distribuicao:${s.colaborador.id}`, 120, 60))) {
    await registarEvento("limite_excedido", "aviso", { colaboradorId: s.colaborador.id, detalhe: { acao: "distribuicao" } });
    return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
  }
  const v = esquema.safeParse(m);
  if (!v.success) return { erro: v.error.issues[0]?.message ?? "Dados inválidos." };
  const d = v.data;
  try {
    if (d.tipo === "alocar") await alocarBD(s, d.obra, d.pessoas, d.empresas, d.dias);
    else if (d.tipo === "mover") await moverBD(s, d.ids, d.obra, d.desvio);
    else await retirarBD(s, d.ids);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/distribuicao");
  return { ok: "Guardado." };
}
