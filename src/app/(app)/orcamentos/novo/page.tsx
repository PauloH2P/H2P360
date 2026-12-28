import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { proximoNumeroOrcamento } from "@/lib/dados/comercial";
import { empresasParaEscolher } from "@/lib/dados/empresas";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { sharepointConfigurado } from "@/lib/dados/sharepoint";
import { leituraConfigurada } from "@/lib/leitura-ia";
import { Cabecalho, hojePt } from "@/components/Campos";
import { NovoOrcamento } from "@/components/NovoOrcamento";

/** Copiar a pasta-modelo pode demorar. */
export const maxDuration = 90;

export default async function NovoOrcamentoPage() {
  const s = await exigir("comercial", "criar");
  const [numero, clientes, pessoas, leituraAtiva, sharepoint] = await Promise.all([
    proximoNumeroOrcamento(), empresasParaEscolher("cliente"), listaColaboradores(), leituraConfigurada(), sharepointConfigurado(),
  ]);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Novo orçamento" voltar={<Link href="/orcamentos" className="text-sm text-brand-ink hover:underline">← Orçamentos</Link>} />
      <NovoOrcamento numero={numero} hoje={hojePt()} eu={s.colaborador.id} clientes={clientes} pessoas={pessoas}
        leituraAtiva={leituraAtiva} sharepoint={sharepoint} criaClientes={podeTodos(s, "empresas", "criar")} />
    </div>
  );
}
