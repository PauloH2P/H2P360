import Link from "next/link";
import { exigir } from "@/lib/auth";
import { Cabecalho } from "@/components/Campos";
import { FormAcao } from "@/components/FormAcao";
import { importarHistorico } from "../../fluxo-acoes";

export default async function ImportarHistorico() {
  await exigir("utilizadores", "gerir");
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Importar histórico" voltar={<Link href="/compras" className="text-sm text-brand-ink hover:underline">← Compras</Link>} />
      <div className="cartao space-y-3">
        <p className="text-sm text-muted">
          Escolha o ficheiro COMPRAS.xlsx. As linhas aparecem em Compras com a indicação &quot;histórico&quot;. Pode importar de novo sempre que o Excel mudar:
          cada importação substitui a anterior. As obras que faltarem são criadas. Os mapas comparativos feitos na app não são alterados.
        </p>
        <FormAcao acao={importarHistorico} botao="Importar">
          <div className="col-span-full">
            <label className="rotulo" htmlFor="ficheiro">Ficheiro COMPRAS (.xlsx) *</label>
            <input id="ficheiro" name="ficheiro" type="file" accept=".xlsx,.xlsm" required className="campo" />
          </div>
        </FormAcao>
      </div>
    </div>
  );
}
