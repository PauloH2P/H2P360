"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { exigirAdmin, getSessao } from "@/lib/auth";

export type Resultado = { ok?: string; erro?: string };

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Transferir / atribuir / devolver uma ferramenta. "" = armazém. */
export async function movimentarFerramenta(_: Resultado, formData: FormData): Promise<Resultado> {
  await getSessao();
  const supabase = await createClient();
  const id = String(formData.get("ferramenta_id"));
  const para = String(formData.get("para") ?? "");
  const { error } = await supabase.rpc("movimentar_ferramenta", {
    p_ferramenta: id,
    p_para: para || null,
    p_notas: String(formData.get("notas") ?? ""),
  });
  if (error) return { erro: error.message };
  revalidatePath("/ferramentas");
  return { ok: "Movimento registado." };
}

export async function guardarFerramenta(_: Resultado, formData: FormData): Promise<Resultado> {
  await exigirAdmin();
  const supabase = await createClient();
  const id = formData.get("id") ? String(formData.get("id")) : null;
  const txt = (k: string) => {
    const v = String(formData.get(k) ?? "").trim();
    return v || null;
  };
  const dados = {
    n_inventario: txt("n_inventario"),
    marca: txt("marca"),
    nome: txt("nome"),
    categoria: txt("categoria")?.toUpperCase() ?? null,
    n_serie: txt("n_serie"),
    ref_produto: txt("ref_produto"),
    garantia: txt("garantia"),
    data_compra: txt("data_compra"),
    notas: txt("notas"),
    estado: txt("estado") ?? "ativa",
  };
  if (!dados.nome) return { erro: "O nome é obrigatório." };

  if (id) {
    const { error } = await supabase.from("ferramentas").update(dados).eq("id", id);
    if (error) return { erro: error.message };
    revalidatePath(`/ferramentas/${id}`);
    return { ok: "Ferramenta atualizada." };
  }
  const { data, error } = await supabase.from("ferramentas").insert(dados).select("id").single();
  if (error) return { erro: error.message.includes("duplicate") ? "Já existe uma ferramenta com esse n.º de inventário." : error.message };
  await supabase.from("movimentos_ferramenta").insert({ ferramenta_id: data.id, tipo: "registo", notas: "Criada na app" });
  redirect(`/ferramentas/${data.id}`);
}

export async function guardarColaborador(_: Resultado, formData: FormData): Promise<Resultado> {
  await exigirAdmin();
  const supabase = await createClient();
  const id = formData.get("id") ? String(formData.get("id")) : null;
  const email = String(formData.get("email") ?? "").trim().toLowerCase() || null;
  const dados = {
    nome: String(formData.get("nome") ?? "").trim(),
    email,
    telefone: String(formData.get("telefone") ?? "").trim() || null,
    perfil: formData.get("perfil") === "admin" ? "admin" : "colaborador",
    ativo: formData.get("ativo") !== "nao",
  };
  if (!dados.nome) return { erro: "O nome é obrigatório." };
  const { error } = id
    ? await supabase.from("colaboradores").update(dados).eq("id", id)
    : await supabase.from("colaboradores").insert(dados);
  if (error) return { erro: error.message.includes("duplicate") ? "Esse email já está a ser usado." : error.message };
  revalidatePath("/colaboradores");
  return { ok: id ? "Colaborador atualizado." : "Colaborador adicionado." };
}

/** Cria o acesso (conta) com uma password inicial. Precisa de SUPABASE_SECRET_KEY no servidor. */
export async function criarAcesso(_: Resultado, formData: FormData): Promise<Resultado> {
  await exigirAdmin();
  const admin = createAdminClient();
  if (!admin) {
    return { erro: "Falta configurar SUPABASE_SECRET_KEY no servidor. Em alternativa, o colaborador usa “Primeiro acesso” no ecrã de login." };
  }
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { erro: "A password inicial tem de ter pelo menos 8 caracteres." };
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) return { erro: error.message };
  revalidatePath("/colaboradores");
  return { ok: "Acesso criado. Envie a password ao colaborador." };
}
