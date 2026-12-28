"use client";

import Link from "next/link";
import { useMemo, useOptimistic, useState, useTransition, type DragEvent } from "react";
import { mudarDistribuicao, type MudancaDistribuicao } from "@/app/(app)/distribuicao-acoes";
import { ESTADOS_OBRA } from "@/lib/obras";
import {
  alocacoesDoCartao, diasALargar, diasEntre, eFimDeSemana, maisDias, mesmoCartao, nomeCurto, segundaDe, semAcentos, type Alocacao, type Semana,
} from "@/lib/distribuicao";

type Obra = { id: string; codigo: string; nome: string; estado: string; editavel: boolean };
type Pessoa = { id: string; nome: string; categoria: string | null; empresa_id: string; ativo: boolean };
type Empresa = { id: string; nome: string; propria: boolean; ativa: boolean };
/** O que está na mão: funcionários e empresas escolhidos no painel, ou um cartão que já está na grelha. */
type Painel = { tipo: "painel"; pessoas: string[]; empresas: string[] };
type NaMao = Painel | { tipo: "cartao"; a: Alocacao };

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const nomeDia = (d: string) => DIAS[new Date(`${d}T00:00:00Z`).getUTCDay()];
const diaMes = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

const quem = (a: Pick<Alocacao, "colaborador_id" | "empresa_id">) => (a.colaborador_id ?? a.empresa_id)!;
const alternar = (s: Set<string>, id: string) => { const r = new Set(s); if (!r.delete(id)) r.add(id); return r; };

function aplicar(as: Alocacao[], m: MudancaDistribuicao): Alocacao[] {
  const juntar = (base: Alocacao[], novas: Omit<Alocacao, "id">[]) => {
    const r = [...base];
    for (const n of novas) {
      if (!r.some((x) => x.data === n.data && x.obra_id === n.obra_id && mesmoCartao(x, n))) r.push({ ...n, id: `novo-${n.data}-${n.obra_id}-${quem(n)}` });
    }
    return r;
  };
  if (m.tipo === "alocar") {
    const quens = [...(m.empresas as string[]).map((e) => ({ empresa_id: e, colaborador_id: null })), ...(m.pessoas as string[]).map((p) => ({ empresa_id: null, colaborador_id: p }))];
    return juntar(as, m.dias.flatMap((data) => quens.map((x) => ({ data, obra_id: m.obra as string, ...x }))));
  }
  const ids = m.ids as string[];
  const resto = as.filter((a) => !ids.includes(a.id));
  if (m.tipo === "retirar") return resto;
  return juntar(resto, as.filter((a) => ids.includes(a.id)).map((a) => ({ data: maisDias(a.data, m.desvio), obra_id: m.obra as string, colaborador_id: a.colaborador_id, empresa_id: a.empresa_id })));
}

/** Grelha obras × dias, com o painel dos funcionários por empresa. Um cartão é um funcionário ou a empresa inteira; no painel
 * podem escolher-se vários. Arrastam-se, ou toca-se neles e depois no destino. */
export function GrelhaDistribuicao({ semanas, hoje, alocacoes, obras, pessoas, empresas }: {
  semanas: Semana[]; hoje: string; alocacoes: Alocacao[]; obras: Obra[]; pessoas: Pessoa[]; empresas: Empresa[];
}) {
  const [lista, otimista] = useOptimistic(alocacoes, aplicar);
  const [aGuardar, comecar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [semanaInteira, setSemanaInteira] = useState(true);
  const [naMao, setNaMao] = useState<NaMao | null>(null);
  const [aArrastar, setAArrastar] = useState(false); // sem os botões "+", que mudariam a grelha a meio do arrasto
  const [alvo, setAlvo] = useState<{ obra: string; dia: string } | null>(null);
  const [q, setQ] = useState("");
  const [fechadas, setFechadas] = useState<Set<string>>(new Set()); // empresas fechadas no painel
  const [aberto, setAberto] = useState<string | null>(null); // cartão de empresa aberto na grelha

  const podeEditar = obras.some((o) => o.editavel);
  const porId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const empresaPorId = useMemo(() => new Map(empresas.map((e) => [e.id, e])), [empresas]);
  const { celulas, obrasNoDia, diasPor } = useMemo(() => {
    const celulas = new Map<string, Alocacao[]>(), obrasNoDia = new Map<string, number>(), diasPor = new Map<string, Set<string>>();
    for (const a of lista) {
      const c = `${a.obra_id}|${a.data}`, d = `${quem(a)}|${a.data}`;
      celulas.set(c, [...(celulas.get(c) ?? []), a]);
      obrasNoDia.set(d, (obrasNoDia.get(d) ?? 0) + 1);
      diasPor.set(quem(a), (diasPor.get(quem(a)) ?? new Set()).add(a.data));
    }
    // Mesma ordem em todos os dias: primeiro as empresas inteiras, depois os funcionários por nome.
    const chave = (a: Alocacao) => (a.empresa_id ? `0${empresaPorId.get(a.empresa_id)?.nome}` : `1${porId.get(a.colaborador_id!)?.nome}`);
    for (const as of celulas.values()) as.sort((x, y) => chave(x).localeCompare(chave(y), "pt"));
    return { celulas, obrasNoDia, diasPor };
  }, [lista, porId, empresaPorId]);
  /** Dias em que o funcionário está distribuído, ele próprio ou com a empresa inteira. */
  const diasDe = (p: Pessoa) => new Set([...(diasPor.get(p.id) ?? []), ...(diasPor.get(p.empresa_id) ?? [])]).size;
  const grupos = useMemo(() => {
    const t = semAcentos(q.trim());
    return empresas.filter((e) => e.ativa).map((e) => {
      const daEmpresa = semAcentos(e.nome).includes(t);
      return { e, daEmpresa, ps: pessoas.filter((p) => p.ativo && p.empresa_id === e.id && (daEmpresa || semAcentos(p.nome).includes(t))) };
    }).filter((g) => g.daEmpresa || g.ps.length);
  }, [empresas, pessoas, q]);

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
    if (mao.tipo === "painel") {
      // Quem vai com a empresa inteira não precisa de um cartão só seu.
      const pessoasSos = mao.pessoas.filter((id) => !mao.empresas.includes(porId.get(id)?.empresa_id ?? ""));
      return enviar({ tipo: "alocar", obra: obra.id, pessoas: pessoasSos, empresas: mao.empresas, dias: diasALargar(dia, semanaInteira) });
    }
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
  const nomeDe = (id: string) => { const p = porId.get(id); return p ? nomeCurto(p.nome) : empresaPorId.get(id)?.nome ?? ""; };
  const idsNaMao = !naMao ? [] : naMao.tipo === "cartao" ? [quem(naMao.a)] : [...naMao.empresas, ...naMao.pessoas];
  const nomeNaMao = idsNaMao.length > 2 ? `${idsNaMao.length} escolhidos` : idsNaMao.map(nomeDe).join(" e ");

  /** Cartão do painel. Tocar junta-o ou tira-o da escolha; arrastar um dos escolhidos leva-os todos. */
  const cartaoPainel = (lado: "pessoas" | "empresas", id: string, texto: string, nome: string, detalhe: string | null, cor: string, dias?: number) => {
    const escolha: Painel = naMao?.tipo === "painel" ? naMao : { tipo: "painel", pessoas: [], empresas: [] };
    const sel = escolha[lado].includes(id);
    const nova: Painel = { ...escolha, [lado]: sel ? escolha[lado].filter((x) => x !== id) : [...escolha[lado], id] };
    const so: Painel = { tipo: "painel", pessoas: [], empresas: [], [lado]: [id] };
    return (
      <button type="button" draggable={podeEditar} disabled={!podeEditar} aria-pressed={sel} title={[nome, detalhe].filter(Boolean).join(" · ")}
              onDragStart={(e) => arrastar(e, sel ? escolha : so, nome)} onDragEnd={fimArrastar}
              onClick={() => setNaMao(nova.pessoas.length + nova.empresas.length ? nova : null)}
              className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-xs ${podeEditar ? "cursor-grab" : ""} ${cor} ${sel ? "ring-2 ring-brand-ink ring-offset-1" : ""}`}>
        <span className="truncate">{sel && "✓ "}{texto}</span>
        {dias !== undefined && <span className={`shrink-0 ${dias ? "text-muted" : "font-semibold text-warning"}`}>{dias ? `${dias} d` : "livre"}</span>}
      </button>
    );
  };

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
          {/* Altura fixa: se a linha mudasse de altura ao começar a arrastar, a grelha fugia debaixo do rato. */}
          <span className="h-10 basis-full overflow-hidden text-muted sm:h-5" role="status">
            {aGuardar ? "A guardar…" : nomeNaMao ? <>Escolha a obra e o dia para <strong className="text-ink">{nomeNaMao}</strong>. <button type="button" onClick={fimArrastar} className="text-brand-ink underline">Cancelar</button></>
              : "Arraste um funcionário ou a empresa. Para vários, toque em cada um e arraste-os, ou toque no dia."}
          </span>
        </div>
      )}
      {erro && <p className="rounded-md bg-negative-tint px-3 py-2 text-sm text-negative" role="alert">{erro}</p>}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <aside className="cartao flex max-h-72 w-full shrink-0 flex-col gap-2 p-3 lg:max-h-[calc(100vh-15rem)] lg:w-60" aria-label="Funcionários">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou empresa…" aria-label="Pesquisar funcionário ou empresa" className="campo" />
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            {grupos.map(({ e, ps }) => {
              const aberta = !fechadas.has(e.id) || !!q.trim();
              return (
                <section key={e.id} aria-label={e.nome} className="space-y-1">
                  <div className="flex items-center gap-1">
                    <button type="button" aria-expanded={aberta} aria-label={`Funcionários de ${e.nome}`} onClick={() => setFechadas((f) => alternar(f, e.id))} className="w-5 shrink-0 py-1 text-xs text-muted">{aberta ? "▾" : "▸"}</button>
                    {cartaoPainel("empresas", e.id, `${e.nome} (${ps.length})`, e.nome, "Empresa inteira", "border-ink bg-ink font-semibold text-white")}
                  </div>
                  {aberta && ps.length > 0 && (
                    <ul className="space-y-1 pl-6">
                      {ps.map((p) => (
                        <li key={p.id}>{cartaoPainel("pessoas", p.id, p.nome, p.nome, p.categoria, e.propria ? "border-line bg-brand-tint" : "border-line bg-surface-100", diasDe(p))}</li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
            {!grupos.length && <p className="text-xs text-muted">Nenhum funcionário ou empresa encontrado.</p>}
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
                          const p = a.colaborador_id ? porId.get(a.colaborador_id) : undefined;
                          const e = empresaPorId.get(a.empresa_id ?? p?.empresa_id ?? "");
                          if (!e) return null;
                          // A empresa pode dividir-se por várias obras; um funcionário não devia.
                          const repetido = !!p && (obrasNoDia.get(`${a.colaborador_id}|${d}`) ?? 0) > 1;
                          const mexe = o.editavel && (p ? p.ativo : e.ativa) && !a.id.startsWith("novo-");
                          const sel = naMao?.tipo === "cartao" && naMao.a.id === a.id;
                          const curto = p ? nomeCurto(p.nome) : e.nome;
                          const equipa = p ? [] : pessoas.filter((x) => x.ativo && x.empresa_id === e.id);
                          return (
                            <div key={a.id}>
                            <div draggable={mexe} onDragStart={(ev) => arrastar(ev, { tipo: "cartao", a }, curto)} onDragEnd={fimArrastar}
                                 title={`${p ? `${p.nome} · ` : "Empresa inteira · "}${e.nome}${repetido ? " · em mais de uma obra neste dia" : ""}`}
                                 className={`flex items-center gap-1 rounded border px-1 ${sel ? "ring-2 ring-brand" : ""} ${repetido ? "border-warning bg-warning-tint" : !p ? "border-ink bg-ink text-white" : e.propria ? "border-line bg-brand-tint" : "border-line bg-surface-100"} ${mexe ? "cursor-grab" : ""}`}>
                              <button type="button" disabled={!mexe} aria-pressed={sel} onClick={() => setNaMao(sel ? null : { tipo: "cartao", a })} className="min-w-0 flex-1 truncate py-0.5 text-left">
                                {repetido && <span aria-label="Em mais de uma obra neste dia">⚠ </span>}{curto}
                              </button>
                              {equipa.length > 0 && (
                                <button type="button" aria-expanded={aberto === a.id} aria-label={`Ver os funcionários de ${e.nome}`} onClick={() => setAberto(aberto === a.id ? null : a.id)} className="shrink-0 px-0.5">{aberto === a.id ? "▴" : "▾"}</button>
                              )}
                              {o.editavel && !a.id.startsWith("novo-") && (
                                <button type="button" aria-label={`Tirar ${curto} de ${o.codigo}, ${semanaInteira && !eFimDeSemana(d) ? `semana ${s.numero}` : diaMes(d)}`}
                                        onClick={() => enviar({ tipo: "retirar", ids: alocacoesDoCartao(lista, a, semanaInteira).map((x) => x.id).filter((x) => !x.startsWith("novo-")) })}
                                        className={`shrink-0 px-0.5 ${p ? "text-muted hover:text-negative" : "text-white hover:opacity-70"}`}>×</button>
                              )}
                            </div>
                            {aberto === a.id && <ul className="rounded-b border border-t-0 border-ink px-1 py-0.5">{equipa.map((x) => <li key={x.id} className="truncate" title={x.nome}>{nomeCurto(x.nome)}</li>)}</ul>}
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
