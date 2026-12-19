import Link from "next/link";
import { redirect } from "next/navigation";
import { lerSessao } from "@/lib/seguranca/sessao";
import { FormLogin } from "./form";

const AVISOS: Record<string, { cor: string; texto: string }> = {
  "sem-acesso": { cor: "bg-amber-50 text-amber-800", texto: "A sua conta não está ligada a um colaborador ativo. Fale com o administrador." },
  password: { cor: "bg-green-50 text-green-800", texto: "Password definida. Já pode entrar." },
  sessao: { cor: "bg-amber-50 text-amber-800", texto: "A sua sessão terminou. Entre de novo." },
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await lerSessao()) redirect("/");
  const { aviso } = await searchParams;
  const a = typeof aviso === "string" ? AVISOS[aviso] : undefined;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="cartao w-full max-w-sm">
        <h1 className="mb-1 text-2xl font-bold text-marca">H2P360</h1>
        <p className="mb-6 text-sm text-slate-500">Entrar com o seu email da empresa</p>
        {a && <p className={`mb-4 rounded-lg p-3 text-sm ${a.cor}`}>{a.texto}</p>}
        <FormLogin />
        <div className="mt-6 space-y-1 text-center text-sm text-slate-500">
          <p><Link href="/recuperar" className="font-medium text-marca hover:underline">Esqueci-me da password</Link></p>
          <p>Primeira vez? <Link href="/recuperar?primeiro=1" className="font-medium text-marca hover:underline">Criar a minha password</Link></p>
        </div>
      </div>
    </main>
  );
}
