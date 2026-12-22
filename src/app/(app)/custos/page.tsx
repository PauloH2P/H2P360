import Link from "next/link";
import { exigir } from "@/lib/auth";
import { custosPorObra } from "@/lib/dados/compras";
import { euro, margemObra, pct } from "@/lib/compras";

export default async function CustosPage() {
  await exigir("custos", "ver");
  const obras = (await custosPorObra()).map((o) => ({ ...o, ...margemObra(o) }));
  const soma = (k: "valor_adjudicado" | "comprometido" | "faturado_fornecedores" | "mao_obra") => obras.reduce((t, o) => t + (o[k] ?? 0), 0);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Custos e margem por obra</h1>
      <p className="text-sm text-muted">
        Comprometido = encomendas fechadas (não inclui as abertas nem as anuladas). Faturado = faturas de compra fechadas. Mão de obra = registos de horas.
        Margem prevista = valor adjudicado − comprometido − mão de obra.
      </p>
      <div className="grid gap-3 sm:grid-cols-4">
        {([["Adjudicado", soma("valor_adjudicado")], ["Comprometido", soma("comprometido")], ["Faturado pelos fornecedores", soma("faturado_fornecedores")], ["Mão de obra", soma("mao_obra")]] as const).map(([k, v]) => (
          <div key={k} className="cartao"><div className="text-xs text-muted">{k}</div><div className="text-xl font-bold tabular-nums">{euro(v, 0)}</div></div>
        ))}
      </div>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead>
            <tr><th>Obra</th><th className="text-right">Adjudicado</th><th className="text-right">Comprometido</th><th className="text-right">Faturado</th>
              <th className="text-right">Mão de obra</th><th className="text-right">Margem prevista</th><th className="text-right">Objetivo</th></tr>
          </thead>
          <tbody>
            {obras.map((o) => {
              const abaixo = o.margem_pct !== null && o.margem_prevista_pct !== null && o.margem_pct < o.margem_prevista_pct;
              return (
                <tr key={o.id} className="hover:bg-brand-tint/40">
                  <td className="min-w-56"><Link href={`/custos/${o.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{o.codigo}</Link> <span className="text-xs">{o.nome}</span></td>
                  <td className="whitespace-nowrap text-right tabular-nums">{o.valor_adjudicado ? euro(o.valor_adjudicado, 0) : <span className="text-warning">sem valor</span>}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{euro(o.comprometido, 0)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums text-xs">{euro(o.faturado_fornecedores, 0)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums text-xs">{euro(o.mao_obra, 0)}</td>
                  <td className={`whitespace-nowrap text-right tabular-nums font-semibold ${o.margem !== null && o.margem < 0 ? "text-negative" : abaixo ? "text-warning" : ""}`}>
                    {o.margem === null ? "—" : <>{euro(o.margem, 0)} <span className="text-xs">({pct(o.margem_pct)})</span></>}
                  </td>
                  <td className="whitespace-nowrap text-right text-xs">{pct(o.margem_prevista_pct)}</td>
                </tr>
              );
            })}
            {!obras.length && <tr><td colSpan={7} className="text-center text-sm text-muted">Sem obras ativas.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
