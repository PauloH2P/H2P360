import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { acumuladoEstrutura, analisePorObra, analisePorPeriodo, type ValoresAnalise } from "@/lib/dados/financeiro";
import { listaObras } from "@/lib/dados/compras";
import { euro, pct } from "@/lib/compras";
import { pctEstrutura } from "@/lib/financeiro";
import { Cabecalho, hojePt, lerId } from "@/components/Campos";
import { FormAcao } from "@/components/FormAcao";
import { Cartoes, FiltroPeriodo, MESES, NomeObra, Separadores, Valor, lerPeriodo, ligacao, nomePeriodo } from "@/components/Financeiro";
import { importarContabilidade } from "../financeiro-acoes";

const COLUNAS: [keyof ValoresAnalise, string][] = [
  ["encomendas", "Encomendas sem fatura"], ["faturas_compra", "Faturas de compra"], ["autos", "Autos aprovados sem fatura"], ["faturas_venda", "Faturas de venda"],
];
const VAZIA: ValoresAnalise = { encomendas: 0, faturas_compra: 0, autos: 0, faturas_venda: 0 };

const Estrutura = ({ v, taxa }: { v: number; taxa: number | null }) => (taxa === null
  ? <><td className="text-right text-muted">—</td><td className="text-right text-muted">—</td></>
  : <><Valor v={v * taxa} /><td className="text-right tabular-nums">{pct(taxa * 100)}</td></>);

/** FINANCEIRO > Análise: o que falta faturar, o faturado e a parte da estrutura, por obra ou por mês e ano (disposição do ficheiro dos centros de custo). */
export default async function AnalisePage({ searchParams }: PageProps<"/analise">) {
  const s = await exigir("analise", "ver");
  const sp = await searchParams;
  const hoje = hojePt(), obra = lerId(sp.obra);
  // "anual" era a vista antiga: hoje é por período, sem ano.
  const vista = sp.vista === "periodo" || sp.vista === "anual" ? "periodo" : "obra";
  const periodo = sp.vista === "anual" ? { ano: null, mes: null } : lerPeriodo(sp, hoje);
  const [obras, acumulado, porObra, porPeriodo] = await Promise.all([
    listaObras(), acumuladoEstrutura(vista === "periodo" ? { ...periodo, mes: null } : periodo),
    vista === "obra" ? analisePorObra(periodo, obra) : [], vista === "periodo" ? analisePorPeriodo(periodo.ano, obra) : [],
  ]);
  const taxa = pctEstrutura(acumulado.estrutura, acumulado.faturado);
  const meses = Array.from({ length: 12 }, (_, i) => `${periodo.ano}-${String(i + 1).padStart(2, "0")}`);
  const linhas = vista === "obra"
    ? porObra.map((l) => ({ ...l, chave: l.obra_id ?? "sem", nome: <NomeObra id={l.obra_id} codigo={l.obra} nome={l.obra_nome} /> }))
    : (periodo.ano ? meses.map((p) => porPeriodo.find((l) => l.periodo === p) ?? { ...VAZIA, periodo: p }) : porPeriodo)
      .map((l) => ({ ...l, chave: l.periodo, nome: <span className="block first-letter:uppercase">{periodo.ano ? MESES[Number(l.periodo.slice(5)) - 1] : l.periodo}</span> }));
  const total = (k: keyof ValoresAnalise) => linhas.reduce((t, l) => t + l[k], 0);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Análise"><Link href="/custos" className="btn-sec">Custos e margem por obra</Link></Cabecalho>
      <Separadores rotulo="Vistas da análise" atual={vista} opcoes={[
        { v: "obra", r: "Por obra", href: ligacao("/analise", { ano: periodo.ano ?? "todos", obra }) }, { v: "periodo", r: "Por mês e ano", href: ligacao("/analise", { vista: "periodo", ano: periodo.ano ?? "todos", obra }) }]} />
      <FiltroPeriodo ocultos={{ vista: vista === "obra" ? null : vista }} periodo={periodo} comMes={vista === "obra"} obras={obras} obra={obra} hoje={hoje} />
      <Cartoes itens={[
        ...COLUNAS.filter(([k]) => k !== "faturas_compra").map(([k, r]) => ({ t: r, v: euro(total(k)) })),
        { t: "Estrutura ÷ faturação", v: taxa === null ? "—" : pct(taxa * 100), nota: acumulado.ate ? `${euro(acumulado.estrutura, 0)} ÷ ${euro(acumulado.faturado, 0)}, até ${acumulado.ate}` : "Falta importar os centros de custo" },
      ]} />
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>{vista === "obra" ? "Obra" : periodo.ano ? "Mês" : "Ano"}</th>{COLUNAS.map(([k, r]) => <th key={k} className="text-right">{r}</th>)}<th className="text-right">Estrutura</th><th className="text-right">Estrutura %</th></tr></thead>
          <tbody>
            {linhas.map((l) => <tr key={l.chave}><td>{l.nome}</td>{COLUNAS.map(([k]) => <Valor key={k} v={l[k]} />)}<Estrutura taxa={taxa} v={l.faturas_venda} /></tr>)}
            {!linhas.length && <tr><td colSpan={7} className="text-sm text-muted">Sem valores em {nomePeriodo(periodo)}.</td></tr>}
          </tbody>
          {linhas.length > 0 && <tfoot><tr className="font-semibold"><td>Total</td>{COLUNAS.map(([k]) => <Valor key={k} v={total(k)} />)}<Estrutura taxa={taxa} v={total("faturas_venda")} /></tr></tfoot>}
        </table>
      </div>
      <p className="text-xs text-muted">
        Valores sem IVA; as notas de crédito descontam. Encomendas sem fatura: a parte das encomendas fechadas que ainda não tem fatura de compra. Autos: pelo mês do auto, com o valor aprovado.
        Estrutura de cada obra = faturas de venda × percentagem da estrutura. A percentagem é o custo de estrutura acumulado a dividir pela faturação acumulada, até ao fim do período ou ao último mês importado.
      </p>
      {podeTodos(s, "analise", "gerir") && (
        <details className="cartao"><summary className="cursor-pointer font-semibold">Importar centros de custo</summary>
          <p className="my-3 text-sm text-muted">
            Escolha o ficheiro mensal «centros custo_H2Plus» (.xlsx). Da folha Dados saem a estrutura de cada mês e a obra de cada fatura de venda. Só ficam guardados os totais por mês, sem o detalhe dos movimentos. Pode importar de novo todos os meses.
          </p>
          <FormAcao acao={importarContabilidade} botao="Importar">
            <div className="col-span-full"><label className="rotulo" htmlFor="ficheiro">Ficheiro dos centros de custo *</label><input id="ficheiro" name="ficheiro" type="file" accept=".xlsx,.xlsm" required className="campo" /></div>
          </FormAcao>
        </details>
      )}
    </div>
  );
}
