"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function FormLogin() {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState(false);

  async function entrar(formData: FormData) {
    setErro(null);
    setAEnviar(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: String(formData.get("email")).trim(),
      password: String(formData.get("password")),
    });
    setAEnviar(false);
    if (error) {
      setErro(
        error.message.includes("Email not confirmed")
          ? "Ainda não confirmou o email. Veja a sua caixa de correio."
          : "Email ou password errados.",
      );
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form action={entrar} className="space-y-4">
      <div>
        <label className="rotulo" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required autoComplete="current-password" className="campo" />
      </div>
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      <button className="btn w-full" disabled={aEnviar}>{aEnviar ? "A entrar…" : "Entrar"}</button>
    </form>
  );
}
