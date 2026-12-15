import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { FormFerramenta } from "@/components/FormFerramenta";

export default async function NovaFerramenta() {
  await exigirAdmin();
  const supabase = await createClient();
  const { data } = await supabase.from("ferramentas").select("categoria");
  const categorias = [...new Set((data ?? []).map((c) => c.categoria).filter(Boolean))].sort() as string[];
  return (
    <div className="space-y-4">
      <Link href="/ferramentas" className="text-sm text-marca hover:underline">← Ferramentas</Link>
      <h1 className="text-2xl font-bold">Nova ferramenta</h1>
      <div className="cartao"><FormFerramenta categorias={categorias} /></div>
      <p className="text-sm text-slate-500">A ferramenta fica em armazém. Depois de guardar pode atribuí-la a um colaborador.</p>
    </div>
  );
}
