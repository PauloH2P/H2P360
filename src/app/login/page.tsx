import Link from "next/link";
import { FormLogin } from "./form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { erro } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="cartao w-full max-w-sm">
        <h1 className="mb-1 text-2xl font-bold text-marca">H2P360</h1>
        <p className="mb-6 text-sm text-slate-500">Entrar com o seu email da empresa</p>
        {erro === "sem-acesso" && (
          <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            A sua conta não está ligada a um colaborador ativo. Fale com o administrador.
          </p>
        )}
        <FormLogin />
        <p className="mt-6 text-center text-sm text-slate-500">
          Primeira vez?{" "}
          <Link href="/primeiro-acesso" className="font-medium text-marca hover:underline">
            Criar a minha password
          </Link>
        </p>
      </div>
    </main>
  );
}
