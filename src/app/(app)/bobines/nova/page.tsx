import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { obrasParaBobines } from "@/lib/dados/bobines";
import { listaFornecedoresAtivos } from "@/lib/dados/docs";
import { Cabecalho, Escolha, hojePt, opcoesObra } from "@/components/Campos";
import { CamposBobine } from "@/components/CamposBobine";
import { FormAcao } from "@/components/FormAcao";
import { criarBobine } from "../../fluxo-acoes";

export default async function NovaBobine() {
  const s = await exigir("bobines", "criar", "proprio");
  const todos = podeTodos(s, "bobines", "criar");
  const [obras, fornecedores] = await Promise.all([obrasParaBobines(s), listaFornecedoresAtivos()]);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Nova bobine" voltar={<Link href="/bobines" className="text-sm text-brand-ink hover:underline">← Controlo de Bobines</Link>} />
      <div className="cartao">
        <FormAcao acao={criarBobine} botao="Registar bobine">
          <Escolha nome="obra_id" rotulo={todos ? "Obra" : "Obra *"} vazio={todos ? "Armazém" : "Escolher…"} opcoes={opcoesObra(obras)} required={!todos} />
          <CamposBobine hoje={hojePt()} fornecedores={fornecedores} />
        </FormAcao>
      </div>
    </div>
  );
}
