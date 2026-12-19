import Link from "next/link";
import { FormRecuperar } from "./form";

export default async function Recuperar({ searchParams }: PageProps<"/recuperar">) {
  const { primeiro } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="cartao w-full max-w-sm">
        <h1 className="mb-1 text-2xl font-bold text-marca">{primeiro ? "Primeiro acesso" : "Recuperar password"}</h1>
        <p className="mb-6 text-sm text-slate-500">
          Indique o email que o administrador registou para si. Enviamos um link para escolher a password.
        </p>
        <FormRecuperar />
        <p className="mt-6 text-center text-sm">
          <Link href="/login" className="text-marca hover:underline">Voltar ao login</Link>
        </p>
      </div>
    </main>
  );
}
