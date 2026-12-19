"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { contaPorEmail, registarFalha, registarSucesso, MAX_FALHAS } from "@/lib/dados/contas";
import { hashFicticio, hashPassword, precisaRehash, verificarPassword, PASSWORD_MAX } from "@/lib/seguranca/password";
import { criarSessao } from "@/lib/seguranca/sessao";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { infoPedido } from "@/lib/seguranca/pedido";
import { lerForm } from "@/lib/validacao";

export type EstadoLogin = { erro?: string; email?: string };

const esquema = z.object({
  email: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.string().min(3).max(254)),
  password: z.string().min(1).max(PASSWORD_MAX),
});

const ERRO = "Email ou password errados.";
const ERRO_LIMITE = "Demasiadas tentativas. Aguarde 15 minutos ou use “Esqueci-me da password”.";

export async function entrar(_: EstadoLogin, formData: FormData): Promise<EstadoLogin> {
  const v = lerForm(esquema, formData);
  if (!v.ok) return { erro: ERRO };
  const { email, password } = v.dados;
  const { ip } = await infoPedido();

  // Limites: por IP (ataques a várias contas) e por email (ataque a uma conta).
  const [okIp, okEmail] = await Promise.all([
    dentroDoLimite(`login:ip:${ip}`, 20, 15 * 60),
    dentroDoLimite(`login:email:${email}`, 10, 15 * 60),
  ]);
  if (!okIp || !okEmail) {
    await registarEvento("limite_excedido", "aviso", { email, detalhe: { acao: "login", por: okIp ? "email" : "ip" } });
    return { erro: ERRO_LIMITE, email };
  }

  const conta = await contaPorEmail(email);
  if (!conta?.password_hash) {
    await verificarPassword(password, await hashFicticio()); // mesmo tempo de resposta
    await registarEvento("login_falhou", "aviso", { email, detalhe: { motivo: conta ? "sem_conta" : "email_desconhecido" } });
    return { erro: ERRO, email };
  }
  if (conta.bloqueada) {
    await registarEvento("login_conta_bloqueada", "aviso", { colaboradorId: conta.colaborador_id, email });
    return { erro: ERRO_LIMITE, email };
  }

  const certa = await verificarPassword(password, conta.password_hash);
  if (!certa) {
    const bloqueou = await registarFalha(conta.colaborador_id);
    await registarEvento(bloqueou ? "conta_bloqueada" : "login_falhou", bloqueou ? "critico" : "aviso", {
      colaboradorId: conta.colaborador_id, email, detalhe: { falhas: bloqueou ? MAX_FALHAS : conta.falhas_seguidas + 1 },
    });
    return { erro: bloqueou ? ERRO_LIMITE : ERRO, email };
  }

  await registarSucesso(conta.colaborador_id, precisaRehash(conta.password_hash) ? await hashPassword(password) : undefined);
  await criarSessao(conta.colaborador_id);
  await registarEvento("login_ok", "info", { colaboradorId: conta.colaborador_id, email });
  redirect("/");
}
