import Link from "next/link";
import { exigir } from "@/lib/auth";
import { analise, type LinhaAnalise } from "@/lib/dados/financeiro";
import { listaObras } from "@/lib/dados/compras";
import { euro } from "@/lib/obras";
import { Cabecalho, hojePt, lerId } from "@/components/Campos";

type Valor = Exclude<keyof LinhaAnalise, "periodo">;
const COLUNAS: [Valor, string][] = [
  ["autos_enviados", "Autos enviados"], ["autos_aprovados", "Autos aprovados"], ["encomendas", "Encomendas"], ["faturas_compra", "Faturas de compra"],
  ["mapas_seco", "Mapas: seco"], ["mapas_compra", "Mapas: compra"],
];
const nomeMes = (m: number) => new Date(Date.UTC(2000, m - 1, 15)).toLocaleDateString("pt-PT", { month: "long", timeZone: "UTC" });

/** FINANCEIRO > Análise: faturação, encomendas, faturas de compra e mapas comparativos, por mês ou por ano. */
export default async function AnalisePage({ searchParams }: PageProps<"/analise">) {
  await exigir("analise", "ver");
  const sp = await searchParams;
  const porAno = sp.vista === "anual";
  const ano = typeof sp.ano === "string" && /^20\d{2}$/.test(sp.ano) ? Number(sp.ano) : Number(hojePt().slice(0, 4));
  const obra = lerId(sp.obra);
  const [dados, obras] = await Promise.all([analise(porAno, ano, obra), listaObras()]);
  const vazia = (periodo: string): LinhaAnalise => ({ periodo, autos_enviados: 0, autos_aprovados: 0, encomendas: 0, faturas_compra: 0, mapas_seco: 0, mapas_compra: 0 });
  // Na vista mensal aparecem os 12 meses, mesmo os que não têm movimento.
  const linhas = porAno ? dados : Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`).map((p) => dados.find((d) => d.periodo === p) ?? vazia(p));
  const total = (k: Valor) => linhas.reduce((t, l) => t + l[k], 0);
  const resultado = (l: { autos_aprovados: number; faturas_compra: number }) => l.autos_aprovados - l.faturas_compra;
  const cel = (v: number) => (v ? euro(v) : "—");
  const link = (v: string) => `/analise?vista=${v}&ano=${ano}${obra ? `&obra=${obra}` : ""}`;
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Análise"><Link href="/custos" className="btn-sec">Custos e margem por obra</Link></Cabecalho>
      <div className="flex gap-2 text-sm">
        {([["mensal", "Mensal"], ["anual", "Anual"]] as const).map(([v, r]) => (
          <Link key={v} href={link(v)} className={`rounded-full px-3 py-1 ${porAno === (v === "anual") ? "bg-brand font-semibold text-ink" : "border border-line-strong bg-surface-200"}`}>{r}</Link>
        ))}
      </div>
      <form className="cartao flex flex-wrap gap-3">
        <input type="hidden" name="vista" value={porAno ? "anual" : "mensal"} />
        {!porAno && <input name="ano" type="number" min={2000} max={2099} defaultValue={ano} aria-label="Ano" className="campo w-28" />}
        <select name="obra" defaultValue={obra ?? ""} className="campo max-w-sm" aria-label="Obra"><option value="">Todas as obras</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}</select>
        <button className="btn">Filtrar</button>
      </form>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>{porAno ? "Ano" : "Mês"}</th>{COLUNAS.map(([k, r]) => <th key={k} className="text-right">{r}</th>)}<th className="text-right">Aprovado − faturas de compra</th></tr></thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.periodo}>
                <td className="first-letter:uppercase">{porAno ? l.periodo : nomeMes(Number(l.periodo.slice(5)))}</td>
                {COLUNAS.map(([k]) => <td key={k} className="text-right tabular-nums">{cel(l[k])}</td>)}
                <td className={`text-right tabular-nums ${resultado(l) < 0 ? "text-negative" : ""}`}>{cel(resultado(l))}</td>
              </tr>
            ))}
            {!linhas.length && <tr><td colSpan={8} className="text-sm text-muted">Ainda sem dados.</td></tr>}
          </tbody>
          {linhas.length > 0 && <tfoot><tr className="font-semibold"><td>Total</td>{COLUNAS.map(([k]) => <td key={k} className="text-right tabular-nums">{euro(total(k))}</td>)}<td className="text-right tabular-nums">{euro(total("autos_aprovados") - total("faturas_compra"))}</td></tr></tfoot>}
        </table>
      </div>
      <p className="text-xs text-muted">Valores sem IVA. Encomendas e faturas de compra: documentos fechados, pela data do documento. Mapas: adjudicados, pela data da adjudicação, incluindo o histórico do COMPRAS (as compras sem data não entram). A mão de obra está em Custos e margem por obra.</p>
    </div>
  );
}
