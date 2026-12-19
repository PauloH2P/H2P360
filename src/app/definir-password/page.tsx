import Link from "next/link";
import type { Metadata } from "next";
import { lerTokenPassword } from "@/lib/dados/contas";
import { PASSWORD_MIN } from "@/lib/seguranca/password";
import { FormDefinir } from "./form";

// O link tem um token: não o enviar a outros sites através do Referer.
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

export default async function DefinirPassword({ searchParams }: PageProps<"/definir-password">) {
  const { t } = await searchParams;
  const info = typeof t === "string" ? await lerTokenPassword(t) : null;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="cartao w-full max-w-sm">
        <h1 className="mb-1 text-2xl font-bold text-ink">Definir password</h1>
        {!info ? (
          <>
            <p className="mb-4 mt-4 rounded-md bg-warning-tint p-3 text-sm text-warning">Este link já foi usado ou expirou.</p>
            <Link href="/recuperar" className="btn w-full">Pedir um novo link</Link>
          </>
        ) : (
          <>
            <p className="mb-6 text-sm text-muted">Olá {info.nome}. Escolha a sua password para entrar na H2P360.</p>
            <FormDefinir token={t as string} email={info.email} minimo={PASSWORD_MIN} />
          </>
        )}
        <p className="mt-6 text-center text-sm"><Link href="/login" className="text-brand-ink hover:underline">Voltar ao login</Link></p>
      </div>
    </main>
  );
}
