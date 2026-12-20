import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listaFornecedores, listaObras } from "@/lib/dados/compras";
import { FormEncomenda } from "@/components/FormsCompras";

export default async function NovaEncomenda({ searchParams }: PageProps<"/encomendas/nova">) {
  await exigir("encomendas", "criar", "proprio");
  const sp = await searchParams;
  const [obras, fornecedores] = await Promise.all([listaObras(), listaFornecedores()]);
  return (
    <div className="space-y-4">
      <Link href="/encomendas" className="text-sm text-brand-ink hover:underline">← Encomendas</Link>
      <h1 className="text-2xl font-bold">Nova encomenda</h1>
      <div className="cartao">
        <FormEncomenda obras={obras} fornecedores={fornecedores} obraInicial={typeof sp.obra === "string" ? sp.obra : undefined} />
      </div>
      <p className="text-sm text-muted">A encomenda fica em rascunho. Depois acrescente as linhas e marque-a como enviada.</p>
    </div>
  );
}
