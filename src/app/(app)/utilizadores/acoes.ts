"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/auth";
import type { Resultado } from "../acoes";

/** Bloqueio "permanente" (100 anos) de uma conta Supabase. */
const BLOQUEIO = "876000h";

/**
 * Ação única de gestão de utilizadores (só administradores).
 * Campos: colaborador_id, acao = password | perfil | ativar | desativar | remover | criar
 */
export async function gerirUtilizador(_: Resultado, formData: FormData): Promise<Resultado> {
  const sessao = await exigirAdmin();
  const supabase = await createClient();
  const admin = createAdminClient();
  if (!admin) return { erro: "Falta configurar SUPABASE_SECRET_KEY no servidor." };

  const id = String(formData.get("colaborador_id") ?? "");
  const acao = String(formData.get("acao") ?? "");
  const proprio = id === sessao.colaborador.id;

  const { data: c, error: erroLer } = await supabase
    .from("colaboradores")
    .select("id, nome, email, perfil, ativo, user_id")
    .eq("id", id)
    .maybeSingle();
  if (erroLer) return { erro: erroLer.message };
  if (!c) return { erro: "Colaborador não encontrado." };

  const fim = (ok: string): Resultado => {
    revalidatePath("/utilizadores");
    revalidatePath("/colaboradores");
    revalidatePath(`/colaboradores/${id}`);
    return { ok };
  };

  switch (acao) {
    case "criar": {
      if (c.user_id) return { erro: "Este colaborador já tem conta." };
      if (!c.email) return { erro: "Adicione primeiro um email ao colaborador." };
      if (!c.ativo) return { erro: "Ative o colaborador antes de criar a conta." };
      const password = String(formData.get("password") ?? "");
      if (password.length < 8) return { erro: "A password tem de ter pelo menos 8 caracteres." };
      const { error } = await admin.auth.admin.createUser({ email: c.email, password, email_confirm: true });
      if (error) return { erro: error.message };
      return fim("Conta criada. Envie a password ao colaborador.");
    }

    case "password": {
      if (!c.user_id) return { erro: "Este colaborador ainda não tem conta." };
      const password = String(formData.get("password") ?? "");
      if (password.length < 8) return { erro: "A password tem de ter pelo menos 8 caracteres." };
      const { error } = await admin.auth.admin.updateUserById(c.user_id, { password });
      if (error) return { erro: error.message };
      return fim("Password alterada. Envie a nova password ao colaborador.");
    }

    case "perfil": {
      if (proprio) return { erro: "Não pode alterar o seu próprio perfil." };
      const perfil = formData.get("perfil") === "admin" ? "admin" : "colaborador";
      const { error } = await supabase.from("colaboradores").update({ perfil }).eq("id", id);
      if (error) return { erro: error.message };
      return fim(perfil === "admin" ? "Passou a administrador." : "Passou a colaborador.");
    }

    case "desativar":
    case "ativar": {
      if (proprio) return { erro: "Não pode desativar a sua própria conta." };
      const ativo = acao === "ativar";
      const { error } = await supabase.from("colaboradores").update({ ativo }).eq("id", id);
      if (error) return { erro: error.message };
      if (c.user_id) {
        const { error: e2 } = await admin.auth.admin.updateUserById(c.user_id, {
          ban_duration: ativo ? "none" : BLOQUEIO,
        });
        if (e2) return { erro: "Estado alterado, mas falhou o bloqueio da conta: " + e2.message };
      }
      return fim(ativo ? "Acesso reativado." : "Acesso desativado. A pessoa deixa de conseguir entrar.");
    }

    case "remover": {
      if (proprio) return { erro: "Não pode remover a sua própria conta." };
      if (!c.user_id) return { erro: "Este colaborador não tem conta." };
      if (formData.get("confirmar") !== "sim") return { erro: "Confirme a remoção." };
      const { error } = await admin.auth.admin.deleteUser(c.user_id);
      if (error) return { erro: error.message };
      await supabase.from("colaboradores").update({ user_id: null }).eq("id", id);
      return fim("Conta removida. O colaborador e o histórico mantêm-se.");
    }

    default:
      return { erro: "Ação desconhecida." };
  }
}
