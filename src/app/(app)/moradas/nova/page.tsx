import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listaObras } from "@/lib/dados/compras";
import { FormMorada } from "@/components/FormsCompras";

export default async function NovaMorada({ searchParams }: PageProps<"/moradas/nova">) {
  await exigir("encomendas", "criar");
  const sp = await searchParams;
  const obras = await listaObras();
  const obraInicial = typeof sp.obra === "string" && obras.some((o) => o.id === sp.obra) ? sp.obra : undefined;
  return (
    <div className="space-y-4">
      <Link href="/moradas" className="text-sm text-brand-ink hover:underline">← Moradas</Link>
      <h1 className="text-2xl font-bold">Nova morada de descarga</h1>
      <div className="cartao"><FormMorada obras={obras} obraInicial={obraInicial} /></div>
    </div>
  );
}
