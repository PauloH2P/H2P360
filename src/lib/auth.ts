import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Sessao = {
  userId: string;
  colaborador: { id: string; nome: string; perfil: "admin" | "colaborador" };
  admin: boolean;
};

/** Lê a sessão e o colaborador ligado à conta. Redireciona para /login se não houver. */
export const getSessao = cache(async (): Promise<Sessao> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, nome, perfil, ativo")
    .eq("user_id", userId)
    .maybeSingle();

  if (!colab || !colab.ativo) redirect("/login?erro=sem-acesso");
  return { userId, colaborador: colab, admin: colab.perfil === "admin" };
});

export async function exigirAdmin() {
  const s = await getSessao();
  if (!s.admin) redirect("/");
  return s;
}
