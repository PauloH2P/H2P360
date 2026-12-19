"use server";

import { z } from "zod";
import { env } from "@/lib/env";
import { contaPorEmail, criarTokenPassword, VALIDADE_REDEFINIR_MIN } from "@/lib/dados/contas";
import { enviarEmail } from "@/lib/seguranca/email";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { infoPedido } from "@/lib/seguranca/pedido";
import { registarEvento } from "@/lib/seguranca/registo";
import { email, lerForm } from "@/lib/validacao";

export type EstadoRecuperar = { ok?: string; erro?: string };

/** A resposta é sempre a mesma, exista ou não o email (não revela quem tem conta). */
const RESPOSTA = `Se o email estiver registado, vai receber um link para definir a password, válido durante ${VALIDADE_REDEFINIR_MIN} minutos. Se não chegar, peça ao administrador.`;

export async function pedirLink(_: EstadoRecuperar, formData: FormData): Promise<EstadoRecuperar> {
  const v = lerForm(z.object({ email }), formData);
  if (!v.ok) return { erro: v.erro };
  const { ip } = await infoPedido();
  const [okIp, okEmail] = await Promise.all([
    dentroDoLimite(`recuperar:ip:${ip}`, 5, 15 * 60),
    dentroDoLimite(`recuperar:email:${v.dados.email}`, 3, 60 * 60),
  ]);
  if (!okIp || !okEmail) {
    await registarEvento("limite_excedido", "aviso", { email: v.dados.email, detalhe: { acao: "recuperar" } });
    return { ok: RESPOSTA };
  }
  const c = await contaPorEmail(v.dados.email);
  await registarEvento("redefinicao_pedida", "info", { colaboradorId: c?.colaborador_id, email: v.dados.email, detalhe: { existe: !!c } });
  if (c) {
    const token = await criarTokenPassword(c.colaborador_id, VALIDADE_REDEFINIR_MIN, null);
    await enviarEmail(c.email, "H2P360: definir a sua password",
      `Olá ${c.nome},\n\nPara definir a sua password na H2P360 abra este link (válido durante ${VALIDADE_REDEFINIR_MIN} minutos e só pode ser usado uma vez):\n\n${env().APP_URL}/definir-password?t=${token}\n\nSe não pediu isto, ignore este email: a sua password não muda.`);
  }
  return { ok: RESPOSTA };
}
