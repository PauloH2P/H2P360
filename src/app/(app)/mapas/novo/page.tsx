import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listaObras } from "@/lib/dados/compras";
import { TIPOS_MAPA } from "@/lib/fluxo";
import { Cabecalho, Campo, Escolha, lerId, opcoesDe, opcoesObra } from "@/components/Campos";
import { FormAcao } from "@/components/FormAcao";
import { importarMapas } from "../../fluxo-acoes";

export default async function NovoMapa({ searchParams }: PageProps<"/mapas/novo">) {
  await exigir("mapas", "criar");
  const obra = lerId((await searchParams).obra);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Importar orçamento" voltar={<Link href="/mapas" className="text-sm text-brand-ink hover:underline">← Mapa Comparativo</Link>} />
      <div className="cartao space-y-3">
        <p className="text-sm text-muted">
          Use o Excel do orçamento da obra (.xlsx ou .xlsm) com as colunas ARTIGO, DESCRIÇÃO, UN, QT, FAM., VENDA (ou Preço ao Cliente) e SECO (ou Preço seco), como no MAPA COMPARATIVO.
          É criado um mapa por família; as linhas sem quantidade (capítulos) ficam de fora.
        </p>
        <FormAcao acao={importarMapas} botao="Criar mapas">
          <Escolha nome="obra_id" rotulo="Obra *" valor={obra} vazio="Escolher…" opcoes={opcoesObra(await listaObras())} required />
          <Escolha nome="tipo" rotulo="Tipo *" valor="material" opcoes={opcoesDe(TIPOS_MAPA)} />
          <Campo nome="objetivo_pct" rotulo="Objetivo: % abaixo do seco *" valor={10} inputMode="decimal" required />
          <div className="col-span-full">
            <label className="rotulo" htmlFor="ficheiro">Ficheiro Excel *</label>
            <input id="ficheiro" name="ficheiro" type="file" accept=".xlsx,.xlsm" required className="campo" />
          </div>
        </FormAcao>
      </div>
    </div>
  );
}
