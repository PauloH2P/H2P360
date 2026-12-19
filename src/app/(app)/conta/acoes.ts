"use server";

import { z } from "zod";
import { getSessao } from "@/lib/auth";
import { alterarPassword, hashAtual } from "@/lib/dados/contas";
import { hashPassword, passwordVazada, problemaPassword, verificarPassword, PASSWORD_MAX } from "@/lib/seguranca/password";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { registarEvento } from "@/lib/seguranca/registo";
import { terminarSessoes } from "@/lib/seguranca/sessao";
import { lerForm } from "@/lib/validacao";

export type EstadoConta = { ok?: string; erro?: string };

const esquema = z.object({
  atual: z.string().max(PASSWORD_MAX),
  nova: z.string().max(PASSWORD_MAX, `Máximo ${PASSWORD_MAX} caracteres.`),
  confirmar: z.string().max(PASSWORD_MAX),
});

export async function mudarPassword(_: EstadoConta, formData: FormData): Promise<EstadoConta> {
  const s = await getSessao();
  const v = lerForm(esquema, formData);
  if (!v.ok) return { erro: v.erro };
  if (!(await dentroDoLimite(`mudar:${s.colaborador.id}`, 5, 15 * 60))) {
    await registarEvento("limite_excedido", "aviso", { colaboradorId: s.colaborador.id, detalhe: { acao: "mudar_password" } });
    return { erro: "Demasiadas tentativas. Aguarde 15 minutos." };
  }
  const guardado = await hashAtual(s.colaborador.id);
  if (!guardado || !(await verificarPassword(v.dados.atual, guardado))) {
    await registarEvento("login_falhou", "aviso", { colaboradorId: s.colaborador.id, email: s.colaborador.email, detalhe: { motivo: "mudar_password" } });
    return { erro: "A password atual está errada." };
  }
  if (v.dados.nova !== v.dados.confirmar) return { erro: "As passwords novas não coincidem." };
  const problema = problemaPassword(v.dados.nova, s.colaborador.email);
  if (problema) return { erro: problema };
  if (v.dados.nova === v.dados.atual) return { erro: "A nova password tem de ser diferente da atual." };
  if (await passwordVazada(v.dados.nova)) return { erro: "Essa password aparece em fugas de dados conhecidas na internet. Escolha outra." };
  await alterarPassword(s.colaborador.id, await hashPassword(v.dados.nova));
  await terminarSessoes(s.colaborador.id, s.tokenHash); // termina as outras sessões
  await registarEvento("password_alterada", "aviso", { colaboradorId: s.colaborador.id, email: s.colaborador.email });
  return { ok: "Password alterada. As outras sessões abertas foram terminadas." };
}
