import Link from "next/link";
import { exigir } from "@/lib/auth";
import { FormEmpresa } from "@/components/FormsObras";

export default async function NovaEmpresa({ searchParams }: PageProps<"/empresas/nova">) {
  const sub = (await searchParams).tipo === "subempreiteiro";
  await exigir(sub ? "empresas" : "clientes", "criar");
  return (
    <div className="space-y-4">
      <Link href={sub ? "/empresas" : "/clientes"} className="text-sm text-brand-ink hover:underline">← {sub ? "Empresas" : "Clientes e donos de obra"}</Link>
      <h1 className="text-2xl font-bold">Nova empresa</h1>
      <div className="cartao"><FormEmpresa e={sub ? { e_subempreiteiro: true } : { e_cliente: true }} /></div>
    </div>
  );
}
