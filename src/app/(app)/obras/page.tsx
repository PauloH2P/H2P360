import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarObras } from "@/lib/dados/obras";
import { ESTADOS_OBRA, euro, horasPt } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";

export default async function ObrasPage({ searchParams }: PageProps<"/obras">) {
  const s = await exigir("obras", "ver", "proprio");
  const todas = podeTodos(s, "obras", "ver");
  const verCustos = podeTodos(s, "custos", "ver");
  const sp = await searchParams;
  const estado = typeof sp.estado === "string" && (sp.estado in ESTADOS_OBRA || sp.estado === "todas") ? sp.estado : "em_curso";
  const texto = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const anoAtual = new Date().getFullYear();
  const anoPedido = Number(sp.ano);
  const ano = Number.isInteger(anoPedido) && Math.abs(anoPedido - anoAtual) <= 2 ? anoPedido : undefined;
  const obras = await listarObras(s, { estado: estado === "todas" ? undefined : estado, texto: texto || undefined, ano });
  const link = (e: string) => `/obras?estado=${e}${texto ? `&q=${encodeURIComponent(texto)}` : ""}${ano ? `&ano=${ano}` : ""}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{todas ? "Obras" : "As minhas obras"}</h1>
        {podeTodos(s, "obras", "criar") && <Link href="/obras/nova" className="btn">+ Nova obra</Link>}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {[...Object.keys(ESTADOS_OBRA), "todas"].map((e) => (
          <Link key={e} href={link(e)} className={`rounded-full px-3 py-1 ${estado === e ? "bg-brand text-ink font-semibold" : "bg-surface-200 border border-line-strong"}`}>
            {ESTADOS_OBRA[e] ?? "Todas"}
          </Link>
        ))}
      </div>

      <form className="flex flex-wrap items-end gap-2" action="/obras">
        <input type="hidden" name="estado" value={estado} />
        <div className="min-w-60 flex-1">
          <label className="rotulo" htmlFor="q">Procurar</label>
          <input id="q" name="q" defaultValue={texto} placeholder="Código, nome, cliente ou localidade" className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="ano">Ano</label>
          <select id="ano" name="ano" defaultValue={ano ?? ""} className="campo">
            <option value="">Todos</option>
            {[anoAtual - 2, anoAtual - 1, anoAtual, anoAtual + 1, anoAtual + 2].map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <button className="btn-sec">Filtrar</button>
      </form>

      {obras.length === 0 ? (
        <div className="cartao text-sm text-muted">Nenhuma obra com estes filtros.</div>
      ) : (
        <>
          <div className="cartao hidden overflow-x-auto p-0 md:block">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Código</th><th>Obra</th><th>Cliente</th><th>Diretor de obra</th><th>Estado</th><th>Fim previsto</th>
                  {verCustos && <><th className="text-right">Adjudicado</th><th className="text-right">Mão de obra</th></>}
                </tr>
              </thead>
              <tbody>
                {obras.map((o) => (
                  <tr key={o.id} className="hover:bg-brand-tint/40">
                    <td><Link href={`/obras/${o.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{o.codigo}</Link></td>
                    <td>{o.nome}<div className="text-xs text-muted">{o.localidade ?? "sem localidade"}</div></td>
                    <td className="text-xs">{o.cliente ?? <span className="text-warning">sem cliente</span>}</td>
                    <td className="text-xs">{o.diretor ?? <span className="text-warning">sem diretor</span>}</td>
                    <td className="text-xs">{ESTADOS_OBRA[o.estado] ?? o.estado}</td>
                    <td className="whitespace-nowrap text-xs tabular-nums">{dataPt(o.data_fim_prevista)}</td>
                    {verCustos && (
                      <>
                        <td className="whitespace-nowrap text-right text-xs tabular-nums">{euro(o.valor_adjudicado)}</td>
                        <td className="whitespace-nowrap text-right text-xs tabular-nums">{euro(o.custo_mo)}<div className="text-muted">{horasPt(o.horas)} h</div></td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Telemóvel: cartões em vez de tabela */}
          <div className="space-y-2 md:hidden">
            {obras.map((o) => (
              <Link key={o.id} href={`/obras/${o.id}`} className="cartao block">
                <div className="flex justify-between gap-2">
                  <span className="font-mono font-semibold text-brand-ink">{o.codigo}</span>
                  <span className="text-xs text-muted">{ESTADOS_OBRA[o.estado]}</span>
                </div>
                <div className="font-medium">{o.nome}</div>
                <div className="text-xs text-muted">{o.cliente ?? "sem cliente"} · {o.localidade ?? "sem localidade"}</div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
