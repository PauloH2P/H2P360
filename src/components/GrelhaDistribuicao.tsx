"use client";

import Link from "next/link";
import { useMemo, useOptimistic, useState, useTransition, type DragEvent } from "react";
import { mudarDistribuicao, type MudancaDistribuicao } from "@/app/(app)/distribuicao-acoes";
import { ESTADOS_OBRA } from "@/lib/obras";
import {
  alocacoesDoCartao, diasALargar, diasEntre, eFimDeSemana, maisDias, nomeCurto, segundaDe, semAcentos, type Alocacao, type Semana,
} from "@/lib/distribuicao";

type Obra = { id: string; codigo: string; nome: string; estado: string; editavel: boolean };
type Pessoa = { id: string; nome: string; categoria: string | null; empresa: string; propria: boolean; ativo: boolean };
/** O que está na mão: um funcionário do painel, ou um cartão que já está na grelha. */
type NaMao = { tipo: "pessoa"; id: string } | { tipo: "cartao"; a: Alocacao };

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const nomeDia = (d: string) => DIAS[new Date(`${d}T00:00:00Z`).getUTCDay()];
const diaMes = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

function aplicar(as: Alocacao[], m: MudancaDistribuicao): Alocacao[] {
  const juntar = (base: Alocacao[], novas: Omit<Alocacao, "id">[]) => {
    const r = [...base];
    for (const n of novas) {
      if (!r.some((x) => x.data === n.data && x.obra_id === n.obra_id && x.colaborador_id === n.colaborador_id)) r.push({ ...n, id: `novo-${n.data}-${n.obra_id}-${n.colaborador_id}` });
    }
    return r;
  };
  if (m.tipo === "alocar") return juntar(as, m.dias.map((data) => ({ data, obra_id: m.obra as string, colaborador_id: m.pessoa as string })));
  const ids = m.ids as string[];
  const resto = as.filter((a) => !ids.includes(a.id));
  if (m.tipo === "retirar") return resto;
  return juntar(resto, as.filter((a) => ids.includes(a.id)).map((a) => ({ data: maisDias(a.data, m.desvio), obra_id: m.obra as string, colaborador_id: a.colaborador_id })));
}

/** Grelha obras × dias, com o painel dos funcionários por empresa. Arrasta-se o cartão, ou toca-se nele e depois no destino. */
export function GrelhaDistribuicao({ semanas, hoje, alocacoes, obras, pessoas }: {
  semanas: Semana[]; hoje: string; alocacoes: Alocacao[]; obras: Obra[]; pessoas: Pessoa[];
}) {
  const [lista, otimista] = useOptimistic(alocacoes, aplicar);
  const [aGuardar, comecar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [semanaInteira, setSemanaInteira] = useState(true);
  const [naMao, setNaMao] = useState<NaMao | null>(null);
  const [aArrastar, setAArrastar] = useState(false); // sem os botões "+", que mudariam a grelha a meio do arrasto
  const [alvo, setAlvo] = useState<{ obra: string; dia: string } | null>(null);
  const [q, setQ] = useState("");

  const podeEditar = obras.some((o) => o.editavel);
  const porId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const { celulas, obrasNoDia, diasDe } = useMemo(() => {
    const celulas = new Map<string, Alocacao[]>(), obrasNoDia = new Map<string, number>(), diasDe = new Map<string, Set<string>>();
    for (const a of lista) {
      const c = `${a.obra_id}|${a.data}`, d = `${a.colaborador_id}|${a.data}`;
      celulas.set(c, [...(celulas.get(c) ?? []), a]);
      obrasNoDia.set(d, (obrasNoDia.get(d) ?? 0) + 1);
      diasDe.set(a.colaborador_id, (diasDe.get(a.colaborador_id) ?? new Set()).add(a.data));
    }
    return { celulas, obrasNoDia, diasDe };
  }, [lista]);
  const empresas = useMemo(() => {
    const t = semAcentos(q.trim());
    const m = new Map<string, Pessoa[]>();
    for (const p of pessoas) if (p.ativo && (!t || semAcentos(`${p.nome} ${p.empresa}`).includes(t))) m.set(p.empresa, [...(m.get(p.empresa) ?? []), p]);
    return [...m];
  }, [pessoas, q]);

  const enviar = (m: MudancaDistribuicao) => {
    setErro(null);
    comecar(async () => {
      otimista(m);
      try {
        const r = await mudarDistribuicao(m);
        if (r.erro) setErro(r.erro);
      } catch {
        setErro("Não foi possível guardar. Verifique a ligação e tente de novo.");
      }
    });
  };
  const fimArrastar = () => { setNaMao(null); setAlvo(null); setAArrastar(false); };
  const largar = (obra: Obra, dia: string, mao: NaMao | null = naMao) => {
    fimArrastar();
    if (!mao || !obra.editavel) return;
    if (mao.tipo === "pessoa") return enviar({ tipo: "alocar", obra: obra.id, pessoa: mao.id, dias: diasALargar(dia, semanaInteira) });
    const semana = semanaInteira && !eFimDeSemana(dia) && !eFimDeSemana(mao.a.data);
    const desvio = semana ? diasEntre(segundaDe(mao.a.data), segundaDe(dia)) : diasEntre(mao.a.data, dia);
    if (desvio === 0 && obra.id === mao.a.obra_id) return;
    enviar({ tipo: "mover", ids: alocacoesDoCartao(lista, mao.a, semana).map((x) => x.id), obra: obra.id, desvio });
  };
  const arrastar = (e: DragEvent, m: NaMao, nome: string) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", nome);
    setNaMao(m); setAArrastar(true);
  };
  const eAlvo = (obra: string, dia: string) => alvo?.obra === obra && diasALargar(alvo.dia, semanaInteira).includes(dia);
  const nomeNaMao = naMao && porId.get(naMao.tipo === "pessoa" ? naMao.id : naMao.a.colaborador_id)?.nome;

  return (
    <div className="space-y-3">
      {podeEditar && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted">Cada cartão ocupa</span>
          <span className="flex overflow-hidden rounded-md border border-line-strong" role="group" aria-label="Cada cartão ocupa">
            {([[true, "Seg. a sex."], [false, "Só o dia"]] as const).map(([v, r]) => (
              <button key={r} type="button" aria-pressed={semanaInteira === v} onClick={() => setSemanaInteira(v)}
                      className={`px-3 py-1.5 ${semanaInteira === v ? "bg-brand font-semibold" : "bg-surface-200 hover:bg-surface-100"}`}>{r}</button>
            ))}
          </span>
          <span className="text-muted" role="status">
            {aGuardar ? "A guardar…" : nomeNaMao ? <>Escolha a obra e o dia para <strong className="text-ink">{nomeCurto(nomeNaMao)}</strong>. <button type="button" onClick={fimArrastar} className="text-brand-ink underline">Cancelar</button></>
              : "Arraste um funcionário para a obra, ou toque nele e depois no dia."}
          </span>
        </div>
      )}
      {erro && <p className="rounded-md bg-negative-tint px-3 py-2 text-sm text-negative" role="alert">{erro}</p>}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <aside className="cartao flex max-h-72 w-full shrink-0 flex-col gap-2 p-3 lg:max-h-[calc(100vh-15rem)] lg:w-60" aria-label="Funcionários">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou empresa…" aria-label="Pesquisar funcionário ou empresa" className="campo" />
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {empresas.map(([empresa, ps]) => (
              <details key={empresa} open>
                <summary className="cursor-pointer py-1 text-xs font-semibold">{empresa} <span className="font-normal text-muted">({ps.length})</span></summary>
                <ul className="space-y-1">
                  {ps.map((p) => {
                    const n = diasDe.get(p.id)?.size ?? 0;
                    const sel = naMao?.tipo === "pessoa" && naMao.id === p.id;
                    return (
                      <li key={p.id}>
                        <button type="button" draggable={podeEditar} disabled={!podeEditar} aria-pressed={sel} title={[p.nome, p.categoria].filter(Boolean).join(" · ")}
                                onDragStart={(e) => arrastar(e, { tipo: "pessoa", id: p.id }, p.nome)} onDragEnd={fimArrastar}
                                onClick={() => setNaMao(sel ? null : { tipo: "pessoa", id: p.id })}
                                className={`flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-xs ${podeEditar ? "cursor-grab" : ""} ${sel ? "border-brand-ink ring-2 ring-brand" : "border-line"} ${p.propria ? "bg-brand-tint" : "bg-surface-100"}`}>
                          <span className="truncate">{p.nome}</span>
                          <span className={`shrink-0 ${n ? "text-muted" : "font-semibold text-warning"}`}>{n ? `${n} d` : "livre"}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </details>
            ))}
            {!empresas.length && <p className="text-xs text-muted">Nenhum funcionário encontrado.</p>}
          </div>
        </aside>

        <div className="max-h-[calc(100vh-15rem)] w-full min-w-0 flex-1 overflow-auto rounded-md border border-line bg-surface-200">
          <table className="w-full border-separate border-spacing-0 text-xs">
            <thead className="sticky top-0 z-[3]">
              <tr>
                <th rowSpan={2} scope="col" className="sticky left-0 z-[4] w-36 min-w-36 bg-ink px-2 py-1 text-left text-white">Obra</th>
                {semanas.map((s) => (
                  <th key={s.segunda} scope="colgroup" colSpan={s.dias.length} className="border-l-2 border-surface-200 bg-ink px-2 py-1 text-center font-semibold text-white">
                    Semana {s.numero} <span className="font-normal opacity-80">· {diaMes(s.dias[0])} a {diaMes(s.dias.at(-1)!)}</span>
                  </th>
                ))}
              </tr>
              <tr>
                {semanas.flatMap((s) => s.dias.map((d, i) => (
                  <th key={d} scope="col" className={`h-7 min-w-24 px-1 text-center font-medium ${i ? "border-l border-line" : "border-l-2 border-line-strong"} ${d === hoje ? "bg-brand font-bold" : "bg-surface-100"}`}>
                    {nomeDia(d)} {diaMes(d)}
                  </th>
                )))}
              </tr>
            </thead>
            <tbody>
              {obras.map((o) => (
                <tr key={o.id}>
                  <th scope="row" className="sticky left-0 z-[2] w-36 min-w-36 border-t border-line bg-surface-200 px-2 py-1 text-left align-top font-normal">
                    <Link href={`/obras/${o.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{o.codigo}</Link>
                    <span className="line-clamp-2 text-muted" title={o.nome}>{o.nome}</span>
                    {o.estado !== "em_curso" && <span className="text-warning">{ESTADOS_OBRA[o.estado]}</span>}
                  </th>
                  {semanas.flatMap((s) => s.dias.map((d, i) => (
                    <td key={d} data-celula={`${o.codigo}|${d}`}
                        onDragOver={o.editavel ? (e) => { e.preventDefault(); if (alvo?.obra !== o.id || alvo.dia !== d) setAlvo({ obra: o.id, dia: d }); } : undefined}
                        onDrop={o.editavel ? (e) => { e.preventDefault(); largar(o, d); } : undefined}
                        className={`h-11 border-t border-line p-0.5 align-top ${i ? "border-l" : "border-l-2 border-l-line-strong"} ${eAlvo(o.id, d) ? "bg-brand/40" : eFimDeSemana(d) ? "bg-surface-100" : ""}`}>
                      <div className="space-y-0.5">
                        {(celulas.get(`${o.id}|${d}`) ?? []).map((a) => {
                          const p = porId.get(a.colaborador_id);
                          if (!p) return null;
                          const repetido = (obrasNoDia.get(`${a.colaborador_id}|${d}`) ?? 0) > 1;
                          const mexe = o.editavel && p.ativo && !a.id.startsWith("novo-");
                          const sel = naMao?.tipo === "cartao" && naMao.a.id === a.id;
                          const curto = nomeCurto(p.nome);
                          return (
                            <div key={a.id} draggable={mexe} onDragStart={(e) => arrastar(e, { tipo: "cartao", a }, p.nome)} onDragEnd={fimArrastar}
                                 title={`${p.nome} · ${p.empresa}${repetido ? " · em mais de uma obra neste dia" : ""}`}
                                 className={`flex items-center gap-1 rounded border px-1 ${sel ? "ring-2 ring-brand" : ""} ${repetido ? "border-warning bg-warning-tint" : p.propria ? "border-line bg-brand-tint" : "border-line bg-surface-100"} ${mexe ? "cursor-grab" : ""}`}>
                              <button type="button" disabled={!mexe} aria-pressed={sel} onClick={() => setNaMao(sel ? null : { tipo: "cartao", a })} className="min-w-0 flex-1 truncate py-0.5 text-left">
                                {repetido && <span aria-label="Em mais de uma obra neste dia">⚠ </span>}{curto}
                              </button>
                              {o.editavel && !a.id.startsWith("novo-") && (
                                <button type="button" aria-label={`Tirar ${curto} de ${o.codigo}, ${semanaInteira && !eFimDeSemana(d) ? `semana ${s.numero}` : diaMes(d)}`}
                                        onClick={() => enviar({ tipo: "retirar", ids: alocacoesDoCartao(lista, a, semanaInteira).map((x) => x.id).filter((x) => !x.startsWith("novo-")) })}
                                        className="shrink-0 px-0.5 text-muted hover:text-negative">×</button>
                              )}
                            </div>
                          );
                        })}
                        {naMao && !aArrastar && o.editavel && (
                          <button type="button" onClick={() => largar(o, d)} aria-label={`Pôr em ${o.codigo}, ${nomeDia(d)} ${diaMes(d)}`}
                                  className="w-full rounded border border-dashed border-brand-ink py-0.5 text-brand-ink hover:bg-brand-tint">+</button>
                        )}
                      </div>
                    </td>
                  )))}
                </tr>
              ))}
              {!obras.length && <tr><td colSpan={99} className="p-4 text-center text-sm text-muted">Não há obras ativas.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
