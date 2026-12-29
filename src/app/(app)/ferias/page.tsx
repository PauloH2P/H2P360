import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { empresasDeTrabalhadores } from "@/lib/dados/empresas";
import { feriasDoAno, pessoasQas } from "@/lib/dados/qas";
import { anoValido, diasUteis, feriados, noAno, posicao } from "@/lib/ferias";
import { diaSemana, semanasDoMes } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Campo, hojePt } from "@/components/Campos";
import { EscolherTrabalhadores } from "@/components/EscolherTrabalhadores";
import { FormAcao } from "@/components/FormAcao";
import { marcarFerias, retirarFerias } from "../qas-acoes";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const curto = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/** QAS > Férias: calendário anual dos trabalhadores das empresas escolhidas; carregar num nome abre o ano dessa pessoa, dia a dia. */
export default async function FeriasPage({ searchParams }: PageProps<"/ferias">) {
  const s = await exigir("ferias", "ver");
  const sp = await searchParams;
  const ano = anoValido(sp.ano, Number(hojePt().slice(0, 4)));
  const [empresas, todas] = await Promise.all([empresasDeTrabalhadores(), feriasDoAno(ano)]);
  const pedidas = [sp.empresa ?? []].flat();
  const validas = empresas.filter((e) => pedidas.includes(e.id));
  // Sem escolha, começa pela H2P.
  const escolhidas = validas.length ? validas : empresas.filter((e) => e.e_propria);
  const pessoas = await pessoasQas(todas.map((f) => f.colaborador_id));
  const visiveis = pessoas.filter((p) => escolhidas.some((e) => e.id === p.empresa_id));
  const doAno = todas.flatMap((f) => { const x = noAno(f, ano); return x ? [{ ...f, ...x, dias: diasUteis(x.inicio, x.fim) }] : []; });
  const de = (id: string) => doAno.filter((f) => f.colaborador_id === id);
  const pessoa = visiveis.find((p) => p.id === sp.pessoa);
  const hoje = hojePt();
  const url = (o: { ano?: number; pessoa?: string }) =>
    `/ferias?${new URLSearchParams([["ano", String(o.ano ?? ano)], ...escolhidas.map((e) => ["empresa", e.id]), ...(o.pessoa ? [["pessoa", o.pessoa]] : [])])}`;
  const meses = MESES.map((nome, i) => {
    const mes = `${ano}-${String(i + 1).padStart(2, "0")}`;
    const fim = new Date(Date.UTC(ano, i + 1, 0)).toISOString().slice(0, 10);
    return { nome, mes, ...posicao(`${mes}-01`, fim, ano) };
  });
  const feriado = feriados(ano);
  const criar = podeTodos(s, "ferias", "criar"), editar = podeTodos(s, "ferias", "editar");

  return (
    <div className="space-y-4">
      <Cabecalho titulo="Férias">
        <div className="flex items-center gap-2">
          <Link href={url({ ano: ano - 1, pessoa: pessoa?.id })} className="btn-sec" aria-label="Ano anterior">‹</Link>
          <span className="min-w-14 text-center font-semibold tabular-nums">{ano}</span>
          <Link href={url({ ano: ano + 1, pessoa: pessoa?.id })} className="btn-sec" aria-label="Ano seguinte">›</Link>
        </div>
      </Cabecalho>

      <form className="cartao flex flex-wrap items-center gap-x-4 gap-y-2">
        <input type="hidden" name="ano" value={ano} />
        <span className="text-sm font-medium">Empresas</span>
        {empresas.map((e) => (
          <label key={e.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="empresa" value={e.id} defaultChecked={escolhidas.some((x) => x.id === e.id)} /> {e.e_propria ? "H2P" : e.nome}
          </label>
        ))}
        <button className="btn-sec">Ver</button>
      </form>

      {criar && (
        <details className="cartao">
          <summary className="cursor-pointer font-semibold">Marcar férias</summary>
          <div className="mt-3">
            <FormAcao acao={marcarFerias} botao="Marcar férias" limpar>
              <EscolherTrabalhadores pessoas={visiveis.filter((p) => p.ativo)} />
              <Campo nome="data_inicio" rotulo="Primeiro dia *" type="date" required />
              <Campo nome="data_fim" rotulo="Último dia *" type="date" required />
              <Campo nome="notas" rotulo="Notas" maxLength={300} />
            </FormAcao>
          </div>
        </details>
      )}

      <div className="cartao overflow-x-auto p-0">
        <div className="min-w-[960px]">
          <div className="flex bg-ink text-[11px] font-semibold uppercase tracking-wider text-white">
            <div className="sticky left-0 z-10 w-44 shrink-0 bg-ink px-3 py-2">Trabalhador</div>
            <div className="relative flex-1">{meses.map((m) => <span key={m.mes} className="absolute inset-y-0 border-l border-white/20 py-2 text-center" style={{ left: `${m.esquerda}%`, width: `${m.largura}%` }}>{m.nome.slice(0, 3)}</span>)}</div>
            <div className="w-24 shrink-0 px-3 py-2 text-right">Dias úteis</div>
          </div>
          {escolhidas.map((e) => {
            const seus = visiveis.filter((p) => p.empresa_id === e.id);
            return (
              <section key={e.id} aria-label={e.nome}>
                <h2 className="bg-surface-100 px-3 py-1.5 text-sm font-semibold"><span className="sticky left-3">{e.e_propria ? "H2P" : e.nome}</span></h2>
                {!seus.length && <p className="px-3 py-2 text-sm text-muted">Sem trabalhadores registados.</p>}
                {seus.map((p) => {
                  const f = de(p.id);
                  return (
                    <div key={p.id} className="flex border-b border-line text-sm" data-pessoa={p.nome}>
                      <div className={`sticky left-0 z-10 w-44 shrink-0 px-3 py-2 ${pessoa?.id === p.id ? "bg-brand-tint" : "bg-surface-200"}`}>
                        <Link href={`${url({ pessoa: p.id })}#pessoa`} className="text-brand-ink hover:underline">{p.nome}</Link>{!p.ativo && <span className="text-xs text-muted"> (inativo)</span>}
                      </div>
                      <div className="relative flex-1">
                        {meses.map((m) => <span key={m.mes} className="absolute inset-y-0 border-l border-line" style={{ left: `${m.esquerda}%` }} />)}
                        {hoje.startsWith(String(ano)) && <span className="absolute inset-y-0 border-l-2 border-ink/40" style={{ left: `${posicao(hoje, hoje, ano).esquerda}%` }} title="Hoje" />}
                        {f.map((x) => {
                          const { esquerda, largura } = posicao(x.inicio, x.fim, ano);
                          const texto = `${dataPt(x.inicio)} a ${dataPt(x.fim)}, ${x.dias} dias úteis${x.notas ? `. ${x.notas}` : ""}`;
                          return (
                            <span key={x.id} role="img" aria-label={`Férias de ${texto}`} title={texto} style={{ left: `${esquerda}%`, width: `${largura}%` }}
                              className="absolute inset-y-1.5 overflow-hidden whitespace-nowrap rounded-sm bg-brand px-0.5 text-[10px] leading-6 text-ink">{largura > 6.5 && `${curto(x.inicio)}–${curto(x.fim)}`}</span>
                          );
                        })}
                      </div>
                      <div className="w-24 shrink-0 px-3 py-2 text-right tabular-nums">{f.reduce((t, x) => t + x.dias, 0)}</div>
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-muted">Os dias úteis não contam sábados, domingos nem feriados nacionais. Os feriados municipais não estão descontados.</p>

      {pessoa && (
        <section id="pessoa" className="cartao scroll-mt-4 space-y-4">
          <h2 className="font-semibold">{pessoa.nome}, {ano}: {de(pessoa.id).reduce((t, x) => t + x.dias, 0)} dias úteis de férias</h2>
          {de(pessoa.id).length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {de(pessoa.id).map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span>{dataPt(x.data_inicio)} a {dataPt(x.data_fim)} <span className="text-xs text-muted">· {x.dias} dias úteis em {ano}{x.notas && ` · ${x.notas}`}</span></span>
                  {editar && <FormAcao acao={retirarFerias} botao="Retirar" sec confirmar="Retirar estas férias?" className="flex"><input type="hidden" name="id" value={x.id} /></FormAcao>}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {meses.map((m) => (
              <div key={m.mes}>
                <h3 className="mb-1 text-sm font-semibold">{m.nome}</h3>
                <div className="grid grid-cols-7 gap-px text-center text-xs">
                  {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => <span key={i} className="text-muted">{d}</span>)}
                  {semanasDoMes(m.mes).flat().map((d, i) => {
                    if (!d) return <span key={i} />;
                    const ferias = de(pessoa.id).some((x) => x.inicio <= d && x.fim >= d);
                    const livre = feriado.has(d) || diaSemana(d) % 6 === 0;
                    return <span key={i} title={feriado.get(d)} className={`rounded-sm py-0.5 tabular-nums ${ferias ? (livre ? "bg-brand/40" : "bg-brand font-semibold text-ink") : livre ? "bg-surface-100 text-muted" : ""}`}>{Number(d.slice(8))}</span>;
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
