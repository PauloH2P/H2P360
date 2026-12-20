import Link from "next/link";
import { getSessao } from "@/lib/auth";
import { INDICADORES, indicadoresAMostrar, indicadoresPermitidos } from "@/lib/indicadores";
import { calcularIndicadores, lerEscolha } from "@/lib/dados/dashboard";
import { EscolherIndicadores } from "@/components/EscolherIndicadores";

export const metadata = { title: "Dashboard · H2P360" };

const TOM = { aviso: "text-warning", alerta: "text-negative" } as const;

export default async function DashboardPage() {
  const s = await getSessao();
  const escolha = await lerEscolha(s.colaborador.id);
  const mostrar = indicadoresAMostrar(s, escolha);
  const valores = await calcularIndicadores(s, mostrar);
  const permitidos = indicadoresPermitidos(s);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Dashboard</h1>

      {mostrar.length ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {mostrar.map((id) => {
            const d = INDICADORES[id];
            const v = valores[id];
            return (
              <Link key={id} href={d.href} className="cartao block p-4 hover:border-line-strong">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{d.titulo}</div>
                <div className={`mt-1 text-3xl font-semibold tabular-nums ${v?.tom ? TOM[v.tom] : ""}`}>{v ? v.valor.toLocaleString("pt-PT") : "–"}</div>
                {v?.nota && <div className="text-xs text-muted">{v.nota}</div>}
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="cartao p-4 text-sm text-muted">Não tem indicadores escolhidos. Escolha abaixo os que quer ver.</p>
      )}

      {permitidos.length > 0 && (
        <details className="cartao p-4" open={!mostrar.length}>
          <summary className="cursor-pointer text-sm font-semibold">Escolher indicadores</summary>
          <div className="mt-3">
            <EscolherIndicadores
              opcoes={permitidos.map((id) => ({ id, titulo: INDICADORES[id].titulo, descricao: INDICADORES[id].descricao, ativo: mostrar.includes(id) }))}
            />
          </div>
        </details>
      )}
    </div>
  );
}
