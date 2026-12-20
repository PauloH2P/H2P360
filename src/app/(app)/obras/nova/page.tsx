import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { empresasParaEscolher } from "@/lib/dados/empresas";
import { FormObra } from "@/components/FormsObras";

export default async function NovaObra() {
  await exigir("obras", "criar");
  const [clientes, donos, colaboradores] = await Promise.all([empresasParaEscolher("cliente"), empresasParaEscolher("dono"), listaColaboradores()]);
  return (
    <div className="space-y-4">
      <Link href="/obras" className="text-sm text-brand-ink hover:underline">← Obras</Link>
      <h1 className="text-2xl font-bold">Nova obra</h1>
      {clientes.length === 0 && (
        <p className="cartao text-sm text-warning">Ainda não há clientes. Crie primeiro o cliente em <Link href="/clientes" className="underline">Clientes e donos de obra</Link>.</p>
      )}
      <div className="cartao"><FormObra clientes={clientes} donos={donos} colaboradores={colaboradores} /></div>
    </div>
  );
}
