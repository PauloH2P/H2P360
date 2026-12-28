import Link from "next/link";
import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { listarRegistos, pessoasParaHoras } from "@/lib/dados/horas";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { obrasParaEscolher } from "@/lib/dados/obras";
import { TIPOS_REGISTO, euro, horasPt, horasSeparadas, mesValido, semanasDoMes, totalHoras } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { BotaoApagarHoras, FormHoras } from "@/components/FormsObras";
import { AbasHoras } from "@/components/AbasHoras";

const SIGLA: Record<string, string> = { ferias: "Férias", falta: "Falta", baixa: "Baixa", formacao: "Formação", feriado: "Feriado" };
const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function mesMais(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Calendário mensal de um trabalhador: horas por dia e por obra; carregar num dia mostra e lança os registos desse dia. */
export default async function CalendarioHorasPage({ searchParams }: PageProps<"/horas/calendario">) {
  const s = await exigir("horas", "ver", "proprio");
  const sp = await searchParams;
  const mes = mesValido(typeof sp.dia === "string" ? sp.dia.slice(0, 7) : sp.mes);
  const verTodos = podeTodos(s, "horas", "ver");
  const lancar = pode(s, "horas", "criar");
  const [paraLancar, todas, obras] = await Promise.all([
    lancar ? pessoasParaHoras(s) : [], verTodos ? listaColaboradores() : [], lancar ? obrasParaEscolher(s) : [],
  ]);
  const escolha = verTodos
    ? todas.map((p) => ({ id: p.id, nome: p.nome }))
    : [{ id: s.colaborador.id, nome: s.colaborador.nome }, ...paraLancar.filter((p) => p.valor !== s.colaborador.id).map((p) => ({ id: p.valor, nome: `${p.nome}${p.grupo === "H2P" ? "" : ` (${p.grupo})`}` }))];
  const pessoa = typeof sp.pessoa === "string" && escolha.some((p) => p.id === sp.pessoa) ? sp.pessoa : s.colaborador.id;
  const nomePessoa = escolha.find((p) => p.id === pessoa)?.nome ?? s.colaborador.nome;
  const registos = await listarRegistos(s, { mes, colaboradorId: pessoa });
  const dia = typeof sp.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.dia) && sp.dia.startsWith(mes) ? sp.dia : null;
  const doDia = dia ? registos.filter((r) => r.data === dia) : [];
  const hoje = new Date().toISOString().slice(0, 10);
  const total = registos.reduce((t, r) => t + totalHoras(r), 0);
  const verCustos = podeTodos(s, "custos", "ver");
  const custo = registos.reduce((t, r) => t + (r.custo ?? 0), 0);
  const url = (o: { mes?: string; dia?: string }) => `/horas/calendario?pessoa=${pessoa}${o.dia ? `&dia=${o.dia}` : `&mes=${o.mes ?? mes}`}`;
  const nm = new Date(`${mes}-15T12:00:00Z`).toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });
  const podeLancarPessoa = lancar && paraLancar.some((p) => p.valor === pessoa);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Registo de horas</h1>
      <AbasHoras atual="calendario" q={`mes=${mes}`} />

      <div className="flex flex-wrap items-end gap-3">
        <form action="/horas/calendario" className="flex items-end gap-2">
          <input type="hidden" name="mes" value={mes} />
          <div>
            <label className="rotulo" htmlFor="c-pessoa">Trabalhador</label>
            <select id="c-pessoa" name="pessoa" defaultValue={pessoa} className="campo">
              {escolha.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </div>
          <button className="btn-sec">Ver</button>
        </form>
        <div className="flex items-center gap-2">
          <Link href={url({ mes: mesMais(mes, -1) })} className="btn-sec" aria-label="Mês anterior">‹</Link>
          <span className="min-w-36 text-center font-semibold">{nm.charAt(0).toUpperCase() + nm.slice(1)}</span>
          <Link href={url({ mes: mesMais(mes, 1) })} className="btn-sec" aria-label="Mês seguinte">›</Link>
        </div>
        <div className="ml-auto text-right text-sm">
          <div className="font-semibold tabular-nums">{horasPt(total)} h</div>
          {verCustos && <div className="text-xs text-muted tabular-nums">{euro(custo)}</div>}
        </div>
      </div>

      <div className="cartao p-2 sm:p-3">
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted">
          {DIAS.map((d) => <div key={d}>{d}</div>)}
        </div>
        {semanasDoMes(mes).map((semana, i) => (
          <div key={i} className="mt-1 grid grid-cols-7 gap-1">
            {semana.map((d, j) => {
              if (!d) return <div key={j} />;
              const regs = registos.filter((r) => r.data === d);
              const h = regs.reduce((t, r) => t + totalHoras(r), 0);
              const ausencia = regs.find((r) => r.tipo !== "obra");
              const fds = j >= 5;
              return (
                <Link key={d} href={url({ dia: d })} aria-label={`Dia ${Number(d.slice(8))}${h ? `, ${horasPt(h)} horas` : ""}`}
                      className={`flex min-h-16 flex-col rounded-md border p-1 text-left text-xs hover:bg-brand-tint/40
                        ${d === dia ? "border-brand ring-2 ring-brand" : "border-line"} ${fds ? "bg-surface-100" : ""} ${d > hoje ? "opacity-50" : ""}`}>
                  <span className={`font-semibold ${d === hoje ? "text-brand-ink" : ""}`}>{Number(d.slice(8))}</span>
                  {h > 0 && <span className="font-bold tabular-nums" title={`Normais + extra + noturnas: ${horasPt(h)} h`}>{horasSeparadas(regs)}</span>}
                  {ausencia && <span className="text-warning">{SIGLA[ausencia.tipo]}</span>}
                  <span className="hidden truncate text-muted sm:block">{[...new Set(regs.map((r) => r.obra).filter(Boolean))].join(" · ")}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </div>

      {dia && (
        <div className="cartao space-y-3">
          <h2 className="font-semibold">{nomePessoa} · {dataPt(dia)}</h2>
          {doDia.length === 0 ? <p className="text-sm text-muted">Sem registos neste dia.</p> : (
            <table className="tabela">
              <thead><tr><th>Tipo / obra</th><th className="text-right">Normais + extra + noturnas</th><th>Obs.</th>{verCustos && <th className="text-right">Custo</th>}<th /></tr></thead>
              <tbody>
                {doDia.map((r) => (
                  <tr key={r.id}>
                    <td className="text-sm">{r.tipo === "obra" ? r.obra : TIPOS_REGISTO[r.tipo]}{r.estadia && " · estadia"}</td>
                    <td className="text-right tabular-nums">{horasSeparadas([r])}</td>
                    <td className="text-xs">{r.obs ?? ""}</td>
                    {verCustos && <td className="text-right tabular-nums">{r.custo == null ? "" : euro(r.custo)}</td>}
                    <td>{pode(s, "horas", "editar", r.criado_por) && <BotaoApagarHoras id={r.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {podeLancarPessoa && dia <= hoje && (
            <FormHoras key={`${pessoa}-${dia}`} registos={doDia.filter((r) => pode(s, "horas", "editar", r.criado_por))} pessoas={paraLancar.filter((p) => p.valor === pessoa)} obras={obras}
                       dataPadrao={dia} pessoaPadrao={pessoa}
                       obraPadrao={obras.find((o) => paraLancar.find((p) => p.valor === pessoa)?.obras.includes(o.id))?.id} />
          )}
        </div>
      )}
    </div>
  );
}
