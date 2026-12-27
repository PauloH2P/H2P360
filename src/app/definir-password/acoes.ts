"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { lerTokenPassword, usarTokenPassword } from "@/lib/dados/contas";
import { hashPassword, passwordVazada, problemaPassword, PASSWORD_MAX } from "@/lib/seguranca/password";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { infoPedido } from "@/lib/seguranca/pedido";
import { registarEvento } from "@/lib/seguranca/registo";
import { lerForm } from "@/lib/validacao";

export type EstadoDefinir = { erro?: string };

const esquema = z.object({
  t: z.string().max(100),
  password: z.string().max(PASSWORD_MAX, `Máximo ${PASSWORD_MAX} caracteres.`),
  confirmar: z.string().max(PASSWORD_MAX),
});

export async function definirPassword(_: EstadoDefinir, formData: FormData): Promise<EstadoDefinir> {
  const v = lerForm(esquema, formData);
  if (!v.ok) return { erro: v.erro };
  const { t, password, confirmar } = v.dados;
  const { ip } = await infoPedido();
  if (!(await dentroDoLimite(`definir:ip:${ip}`, 10, 15 * 60))) {
    await registarEvento("limite_excedido", "aviso", { detalhe: { acao: "definir_password" } });
    return { erro: "Demasiadas tentativas. Aguarde 15 minutos." };
  }
  const info = await lerTokenPassword(t);
  if (!info) {
    await registarEvento("link_invalido", "aviso");
    return { erro: "Este link já foi usado ou expirou. Peça um novo ao administrador." };
  }
  if (password !== confirmar) return { erro: "As passwords não coincidem." };
  const problema = problemaPassword(password, info.email);
  if (problema) return { erro: problema };
  if (await passwordVazada(password)) {
    await registarEvento("password_vazada", "info", { email: info.email });
    return { erro: "Essa password aparece em fugas de dados conhecidas na internet. Escolha outra." };
  }
  const r = await usarTokenPassword(t, await hashPassword(password));
  if (!r) return { erro: "Este link já foi usado ou expirou. Peça um novo ao administrador." };
  await registarEvento("redefinicao_usada", "aviso", { colaboradorId: r.colaborador_id, email: r.email });
  redirect("/login?aviso=password");
}
