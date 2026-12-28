import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listaObras } from "@/lib/dados/compras";
import { empresasParaEscolher } from "@/lib/dados/empresas";
import { sharepointConfigurado } from "@/lib/dados/sharepoint";
import { leituraConfigurada } from "@/lib/leitura-ia";
import { AutoHoras } from "@/components/AutoHoras";
import { Cabecalho } from "@/components/Campos";

export default async function NovoAutoPage() {
  await exigir("autos_horas", "criar");
  const [obras, empresas, leituraAtiva, arquivar] = await Promise.all([listaObras(), empresasParaEscolher("sub"), leituraConfigurada(), sharepointConfigurado()]);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Novo auto de horas" voltar={<Link href="/autos-horas" className="text-sm text-brand-ink hover:underline">← Autos de Subempreiteiros</Link>} />
      <AutoHoras obras={obras.map((o) => ({ id: o.id, nome: `${o.codigo} · ${o.nome}` }))} empresas={[...empresas]} leituraAtiva={leituraAtiva} arquivar={arquivar} />
    </div>
  );
}
