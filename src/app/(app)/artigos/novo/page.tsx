import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listarFamilias } from "@/lib/dados/compras";
import { codigosUnidades } from "@/lib/dados/tabelas";
import { FormArtigo } from "@/components/FormsCompras";

export default async function NovoArtigo() {
  await exigir("encomendas", "criar");
  const [familias, unidades] = await Promise.all([listarFamilias("ativos"), codigosUnidades()]);
  return (
    <div className="space-y-4">
      <Link href="/artigos" className="text-sm text-brand-ink hover:underline">← Artigos</Link>
      <h1 className="text-2xl font-bold">Novo artigo</h1>
      <div className="cartao"><FormArtigo familias={familias} unidades={unidades} /></div>
    </div>
  );
}
