"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { env, smtpConfigurado } from "@/lib/env";
import { exigir } from "@/lib/auth";
import { CODIGOS_PERFIL, PERFIS } from "@/lib/permissoes";
import { alterarPerfil, obterColaborador } from "@/lib/dados/colaboradores";
import { VALIDADE_LINK_ADMIN_H, criarTokenPassword, desbloquearConta, removerConta } from "@/lib/dados/contas";
import { mensagemErro } from "@/lib/dados/erros";
import { enviarEmail } from "@/lib/seguranca/email";
import { registarEvento } from "@/lib/seguranca/registo";
import { terminarSessoes } from "@/lib/seguranca/sessao";
import { enumDe, lerForm, uuid } from "@/lib/validacao";

export type ResultadoUtilizador = { ok?: string; erro?: string; link?: string };

const ACOES = ["link", "email", "perfil", "ativar", "desativar", "remover", "desbloquear", "sessoes"] as const;
const esquema = z.object({
  colaborador_id: uuid,
  acao: enumDe(ACOES),
  perfil: enumDe(CODIGOS_PERFIL, "COLABORADOR"),
  confirmar: z.string().optional(),
});

/** Gestão de utilizadores (só administradores). */
export async function gerirUtilizador(_: ResultadoUtilizador, formData: FormData): Promise<ResultadoUtilizador> {
  const sessao = await exigir("utilizadores", "gerir");
  const v = lerForm(esquema, formData);
  if (!v.ok) return { erro: v.erro };
  const { colaborador_id: id, acao } = v.dados;
  const proprio = id === sessao.colaborador.id;
  const c = await obterColaborador(id);
  if (!c) return { erro: "Colaborador não encontrado." };

  const fim = async (ok: string, tipo?: Parameters<typeof registarEvento>[0], extra: ResultadoUtilizador = {}) => {
    if (tipo) await registarEvento(tipo, "aviso", { colaboradorId: sessao.colaborador.id, email: c.email, detalhe: { alvo: c.id, alvo_nome: c.nome } });
    revalidatePath("/utilizadores");
    revalidatePath(`/colaboradores/${id}`);
    return { ok, ...extra };
  };

  try {
    switch (acao) {
      case "link":
      case "email": {
        // Só o perfil ADMIN: a permissão "gerir utilizadores" pode ser dada a outros perfis em Níveis de acesso.
        if (sessao.colaborador.perfil !== "ADMIN") {
          await registarEvento("acesso_negado", "aviso", {
            colaboradorId: sessao.colaborador.id, email: sessao.colaborador.email, detalhe: { acao: "link_password", alvo: c.id, perfil: sessao.colaborador.perfil },
          });
          return { erro: "Só um utilizador com perfil ADMIN pode gerar links de password." };
        }
        if (!c.email) return { erro: "Adicione primeiro um email ao colaborador." };
        if (!c.ativo) return { erro: "Ative o colaborador antes de dar acesso." };
        const token = await criarTokenPassword(c.id, VALIDADE_LINK_ADMIN_H * 60, sessao.colaborador.id);
        const link = `${env().APP_URL}/definir-password?t=${token}`;
        await registarEvento("link_gerado", "aviso", { colaboradorId: sessao.colaborador.id, email: c.email, detalhe: { alvo: c.id, via: acao } });
        revalidatePath("/utilizadores");
        if (acao === "email") {
          if (!smtpConfigurado()) return { erro: "O envio de email não está configurado (SMTP). Use “Gerar link” e envie-o à pessoa." };
          const ok = await enviarEmail(c.email, "H2P360: definir a sua password",
            `Olá ${c.nome},\n\nPara definir a sua password na H2P360 abra este link (válido durante ${VALIDADE_LINK_ADMIN_H} horas e só pode ser usado uma vez):\n\n${link}\n\nSe não estava à espera deste email, ignore-o.`);
          return ok ? { ok: `Email enviado para ${c.email}.` } : { erro: "Não foi possível enviar o email. Use “Gerar link”." };
        }
        return { ok: `Link criado. É válido durante ${VALIDADE_LINK_ADMIN_H} horas e só pode ser usado uma vez. Envie-o só à própria pessoa.`, link };
      }

      case "perfil": {
        if (proprio) return { erro: "Não pode alterar o seu próprio perfil." };
        if (v.dados.perfil === c.perfil) return { ok: `Já tem o perfil ${PERFIS[c.perfil]}.` };
        await alterarPerfil(id, v.dados.perfil);
        await terminarSessoes(id); // volta a entrar com o novo perfil
        await registarEvento("admin_perfil", "aviso", {
          colaboradorId: sessao.colaborador.id, email: c.email, detalhe: { alvo: c.id, alvo_nome: c.nome, de: c.perfil, para: v.dados.perfil },
        });
        return fim(`Perfil alterado para ${PERFIS[v.dados.perfil]}.`);
      }

      case "desativar":
      case "ativar": {
        if (proprio) return { erro: "Não pode desativar a sua própria conta." };
        const ativo = acao === "ativar";
        await sql`update colaboradores set ativo = ${ativo} where id = ${id}`;
        if (!ativo) await terminarSessoes(id);
        return fim(ativo ? "Acesso reativado." : "Acesso desativado e sessões terminadas. A pessoa deixa de conseguir entrar.",
          ativo ? "admin_ativar" : "admin_desativar");
      }

      case "remover": {
        if (proprio) return { erro: "Não pode remover a sua própria conta." };
        if (!c.tem_conta) return { erro: "Este colaborador não tem conta." };
        if (v.dados.confirmar !== "sim") return { erro: "Confirme a remoção." };
        await removerConta(id);
        return fim("Conta removida. O colaborador e o histórico mantêm-se.", "admin_remover_conta");
      }

      case "desbloquear":
        await desbloquearConta(id);
        return fim("Conta desbloqueada.");

      case "sessoes":
        await terminarSessoes(id, proprio ? sessao.tokenHash : undefined);
        return fim(proprio ? "As suas outras sessões foram terminadas." : "Sessões terminadas: terá de voltar a entrar.", "admin_terminar_sessoes");
    }
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  return { erro: "Ação desconhecida." };
}
