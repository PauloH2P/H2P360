import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listarCategorias } from "@/lib/dados/ferramentas";
import { FormFerramenta } from "@/components/FormFerramenta";

export default async function NovaFerramenta() {
  await exigir("equipamentos", "criar");
  const categorias = await listarCategorias();
  return (
    <div className="space-y-4">
      <Link href="/ferramentas" className="text-sm text-brand-ink hover:underline">← Ferramentas</Link>
      <h1 className="text-2xl font-bold">Nova ferramenta</h1>
      <div className="cartao"><FormFerramenta categorias={categorias} /></div>
      <p className="text-sm text-muted">A ferramenta fica em armazém. Depois de guardar pode atribuí-la a um colaborador.</p>
    </div>
  );
}
