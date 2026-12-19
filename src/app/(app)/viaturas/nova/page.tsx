import Link from "next/link";
import { exigir } from "@/lib/auth";
import { FormViatura } from "@/components/FormsViatura";

export default async function NovaViatura() {
  await exigir("frota", "criar");
  return (
    <div className="space-y-4">
      <Link href="/viaturas" className="text-sm text-brand-ink hover:underline">← Viaturas</Link>
      <h1 className="text-2xl font-bold">Nova viatura</h1>
      <div className="cartao"><FormViatura /></div>
      <p className="text-sm text-muted">A viatura fica no Escritório. Depois de guardar pode atribuí-la a um colaborador.</p>
    </div>
  );
}
