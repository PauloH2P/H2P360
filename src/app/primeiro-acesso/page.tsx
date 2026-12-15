"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function PrimeiroAcesso() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);
  const [aEnviar, setAEnviar] = useState(false);

  async function criar(formData: FormData) {
    setMsg(null);
    const password = String(formData.get("password"));
    if (password !== String(formData.get("confirmar"))) {
      setMsg({ tipo: "erro", texto: "As passwords não coincidem." });
      return;
    }
    setAEnviar(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email: String(formData.get("email")).trim(),
      password,
    });
    setAEnviar(false);
    if (error) {
      setMsg({
        tipo: "erro",
        texto: error.message.includes("Database error")
          ? "Este email não está registado como colaborador. Peça ao administrador para o adicionar."
          : error.message.includes("Password")
            ? "A password tem de ter pelo menos 6 caracteres."
            : "Não foi possível criar a conta: " + error.message,
      });
      return;
    }
    if (data.session) {
      router.replace("/");
      router.refresh();
    } else {
      setMsg({ tipo: "ok", texto: "Conta criada. Confirme o email que lhe enviámos e depois entre." });
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="cartao w-full max-w-sm">
        <h1 className="mb-1 text-2xl font-bold text-marca">Primeiro acesso</h1>
        <p className="mb-6 text-sm text-slate-500">
          Use o email que o administrador registou para si e escolha uma password.
        </p>
        <form action={criar} className="space-y-4">
          <div>
            <label className="rotulo" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required className="campo" />
          </div>
          <div>
            <label className="rotulo" htmlFor="password">Password</label>
            <input id="password" name="password" type="password" minLength={6} required className="campo" />
          </div>
          <div>
            <label className="rotulo" htmlFor="confirmar">Confirmar password</label>
            <input id="confirmar" name="confirmar" type="password" minLength={6} required className="campo" />
          </div>
          {msg && (
            <p className={msg.tipo === "erro" ? "text-sm text-red-600" : "text-sm text-green-700"}>{msg.texto}</p>
          )}
          <button className="btn w-full" disabled={aEnviar}>{aEnviar ? "A criar…" : "Criar conta"}</button>
        </form>
        <p className="mt-6 text-center text-sm">
          <Link href="/login" className="text-marca hover:underline">Voltar ao login</Link>
        </p>
      </div>
    </main>
  );
}
