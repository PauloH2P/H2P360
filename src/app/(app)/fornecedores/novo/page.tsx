import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listarFamilias } from "@/lib/dados/compras";
import { FormFornecedor } from "@/components/FormsCompras";

export default async function NovoFornecedor() {
  await exigir("encomendas", "criar");
  const familias = (await listarFamilias()).filter((f) => f.ativa);
  return (
    <div className="space-y-4">
      <Link href="/fornecedores" className="text-sm text-brand-ink hover:underline">← Fornecedores</Link>
      <h1 className="text-2xl font-bold">Novo fornecedor</h1>
      <div className="cartao"><FormFornecedor familias={familias} /></div>
    </div>
  );
}
