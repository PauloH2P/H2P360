import Link from "next/link";
import { exigir } from "@/lib/auth";
import { proximoNumeroOrcamento } from "@/lib/dados/comercial";
import { empresasParaEscolher } from "@/lib/dados/empresas";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { Cabecalho, hojePt } from "@/components/Campos";
import { FormAcao } from "@/components/FormAcao";
import { CamposOrcamento } from "@/components/Orcamento";
import { criarOrcamento } from "../../fluxo-acoes";

export default async function NovoOrcamento() {
  const s = await exigir("comercial", "criar");
  const [numero, clientes, pessoas] = await Promise.all([proximoNumeroOrcamento(), empresasParaEscolher("cliente"), listaColaboradores()]);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Novo orçamento" voltar={<Link href="/orcamentos" className="text-sm text-brand-ink hover:underline">← Orçamentos</Link>} />
      <div className="cartao">
        <FormAcao acao={criarOrcamento} botao="Criar orçamento">
          <CamposOrcamento numero={numero} hoje={hojePt()} eu={s.colaborador.id} clientes={clientes} pessoas={pessoas} />
        </FormAcao>
      </div>
      <p className="text-sm text-muted">O cliente não está na lista? Crie-o primeiro em <Link href="/empresas/nova" className="text-brand-ink hover:underline">nova empresa</Link>.</p>
    </div>
  );
}
