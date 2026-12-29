import Link from "next/link";
import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { listarRegistos, pessoasParaHoras } from "@/lib/dados/horas";
import { obrasParaEscolher } from "@/lib/dados/obras";
import { eUuid } from "@/lib/dados/colaboradores";
import { TIPOS_REGISTO, diaSemana, diasDoMes, euro, horasPt, mesValido, totalHoras } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { BotaoApagarHoras, FormHoras } from "@/components/FormsObras";
import { AbasHoras } from "@/components/AbasHoras";

const SIGLA: Record<string, string> = { ferias: "F", falta: "Ft", baixa: "B", formacao: "Fm", feriado: "Fr" };

function mesMais(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export default async function HorasPage({ searchParams }: PageProps<"/horas">) {
  const s = await exigir("horas", "ver", "proprio");
  const sp = await searchParams;
  const mes = mesValido(sp.mes);
  const obraId = eUuid(sp.obra) ? sp.obra : undefined;
  const lancar = pode(s, "horas", "criar");
  const verCustos = podeTodos(s, "custos", "ver");
  const [registos, obras, pessoas] = await Promise.all([
    listarRegistos(s, { mes, obraId }), obrasParaEscolher(s), lancar ? pessoasParaHoras(s) : [],
  ]);
  const dias = diasDoMes(mes);
  const linhas = [...new Set(registos.map((r) => r.pessoa))].map((pessoa) => {
    const regs = registos.filter((r) => r.pessoa === pessoa);
    const porDia = new Map<string, { h: number; sigla?: string }>();
    for (const r of regs) {
      const x = porDia.get(r.data) ?? { h: 0 };
      x.h += totalHoras(r);
      if (r.tipo !== "obra") x.sigla = SIGLA[r.tipo];
      porDia.set(r.data, x);
    }
    return { pessoa, empresa: regs[0].empresa, porDia, total: regs.reduce((t, r) => t + totalHoras(r), 0), custo: regs.reduce((t, r) => t + (r.custo ?? 0), 0) };
  });
  const totalDia = (d: string) => linhas.reduce((t, l) => t + (l.porDia.get(d)?.h ?? 0), 0);
  const totalHorasMes = linhas.reduce((t, l) => t + l.total, 0);
  const totalCusto = linhas.reduce((t, l) => t + l.custo, 0);
  const url = (m: string, o = obraId) => `/horas?mes=${m}${o ? `&obra=${o}` : ""}`;
  const nm = new Date(`${mes}-15T12:00:00Z`).toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });
  const nomeMes = nm.charAt(0).toUpperCase() + nm.slice(1);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Registo de horas</h1>
      <AbasHoras atual="mes" q={`mes=${mes}`} />

      {lancar && (
        <div className="cartao">
          <h2 className="mb-3 font-semibold">Lançar horas</h2>
          {obras.length === 0
            ? <p className="text-sm text-muted">Não há obras abertas em que possa lançar horas.</p>
            : <FormHoras pessoas={pessoas} obras={obras} obraPadrao={obraId} />}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-2">
          <Link href={url(mesMais(mes, -1))} className="btn-sec" aria-label="Mês anterior">‹</Link>
          <span className="min-w-36 text-center font-semibold">{nomeMes}</span>
          <Link href={url(mesMais(mes, 1))} className="btn-sec" aria-label="Mês seguinte">›</Link>
        </div>
        <form action="/horas" className="flex items-end gap-2">
          <input type="hidden" name="mes" value={mes} />
          <div>
            <label className="rotulo" htmlFor="f-obra">Obra</label>
            <select id="f-obra" name="obra" defaultValue={obraId ?? ""} className="campo">
              <option value="">Todas</option>
              {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
            </select>
          </div>
          <button className="btn-sec">Ver</button>
        </form>
        <div className="ml-auto text-right text-sm">
          <div className="font-semibold tabular-nums">{horasPt(totalHorasMes)} h</div>
          {verCustos && <div className="text-xs text-muted tabular-nums">{euro(totalCusto)}</div>}
        </div>
      </div>

      {linhas.length === 0 ? <div className="cartao text-sm text-muted">Sem horas neste mês.</div> : (
        <div className="cartao overflow-x-auto p-0">
          <table className="tabela text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 z-10">Pessoa</th>
                {dias.map((d) => <th key={d} className={`px-1 text-center ${[0, 6].includes(diaSemana(d)) ? "opacity-70" : ""}`}>{Number(d.slice(8))}</th>)}
                <th className="text-right">Total</th>{verCustos && <th className="text-right">Custo</th>}
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.pessoa}>
                  <td className="sticky left-0 bg-surface-200 whitespace-nowrap">{l.pessoa}{l.empresa && <div className="text-muted">{l.empresa}</div>}</td>
                  {dias.map((d) => {
                    const x = l.porDia.get(d);
                    return <td key={d} className={`px-1 text-center tabular-nums ${[0, 6].includes(diaSemana(d)) ? "bg-surface-100" : ""}`}>{x ? (x.sigla ?? horasPt(x.h)) : ""}</td>;
                  })}
                  <td className="text-right font-semibold tabular-nums">{horasPt(l.total)}</td>
                  {verCustos && <td className="whitespace-nowrap text-right tabular-nums">{euro(l.custo)}</td>}
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="sticky left-0 bg-surface-200">Total</td>
                {dias.map((d) => <td key={d} className="px-1 text-center tabular-nums">{totalDia(d) ? horasPt(totalDia(d)) : ""}</td>)}
                <td className="text-right tabular-nums">{horasPt(totalHorasMes)}</td>
                {verCustos && <td className="whitespace-nowrap text-right tabular-nums">{euro(totalCusto)}</td>}
              </tr>
            </tbody>
          </table>
          <p className="px-3 py-2 text-xs text-muted">F férias · Ft falta · B baixa · Fm formação · Fr feriado</p>
        </div>
      )}

      {registos.length > 0 && (
        <details className="cartao">
          <summary className="cursor-pointer font-semibold">Registos do mês ({registos.length})</summary>
          <div className="mt-3 overflow-x-auto">
            <table className="tabela">
              <thead><tr><th>Data</th><th>Pessoa</th><th>Tipo / obra</th><th className="text-right">Horas</th><th>Obs.</th>{verCustos && <th className="text-right">Custo</th>}<th /></tr></thead>
              <tbody>
                {registos.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-xs tabular-nums">{dataPt(r.data)}</td>
                    <td>{r.pessoa}</td>
                    <td className="text-xs">{r.tipo === "obra" ? r.obra : TIPOS_REGISTO[r.tipo]}{r.estadia && " · estadia"}</td>
                    <td className="text-right tabular-nums">{horasPt(totalHoras(r))}</td>
                    <td className="text-xs">{r.obs ?? ""}</td>
                    {verCustos && <td className="text-right tabular-nums">{r.tipo === "obra" ? (r.custo == null ? <span className="text-warning">sem valor/hora</span> : euro(r.custo)) : ""}</td>}
                    <td>{pode(s, "horas", "editar", r.criado_por) && <BotaoApagarHoras id={r.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
