import Link from "next/link";
import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { NOMES_ENTIDADE, documentosEmFalta, eEntidade, listarDocumentos, pessoasParaDocumentos, tiposDocumento, type Entidade } from "@/lib/dados/documentos";
import { listaObras } from "@/lib/dados/compras";
import { empresasParaEscolher } from "@/lib/dados/empresas";
import { NOMES_ESTADO_DOC, estadoDocumento, type EstadoDoc } from "@/lib/obras";
import { sharepointConfigurado } from "@/lib/dados/sharepoint";
import { leituraConfigurada } from "@/lib/leitura-ia";
import { palavras } from "@/lib/qas";
import type { Dono } from "@/components/FormsObras";
import { JuntarDocumentos } from "@/components/JuntarDocumentos";
import { lerTexto } from "@/components/Campos";
import { TabelaDocumentos } from "@/components/Documentos";

const FICHA = { obra: "obras", subempreiteiro: "empresas", trabalhador: "colaboradores" } as const;
const FILTROS: Record<string, string> = { atencao: "Expirados e a expirar", expirado: NOMES_ESTADO_DOC.expirado, a_expirar: NOMES_ESTADO_DOC.a_expirar, em_falta: "Em falta", todos: "Todos", inativos: "Inativos" };

export default async function DocumentosPage({ searchParams }: PageProps<"/documentos">) {
  const s = await exigir("qas", "ver", "proprio");
  const todos = podeTodos(s, "qas", "ver");
  const sp = await searchParams;
  const filtro = typeof sp.estado === "string" && sp.estado in FILTROS ? sp.estado : "atencao";
  const entidade = eEntidade(sp.de) ? sp.de : undefined;
  const q = lerTexto(sp.q, 60);
  const juntarTodos = todos && podeTodos(s, "qas", "criar");
  const [docs, tipos, pessoas, obras, subs, emFalta, leituraAtiva, guardaFicheiros] = await Promise.all([
    listarDocumentos({ soColaborador: todos ? undefined : s.colaborador.id, entidade }),
    tiposDocumento(),
    juntarTodos ? pessoasParaDocumentos() : [], juntarTodos ? listaObras() : [], juntarTodos ? empresasParaEscolher("sub") : [],
    todos ? documentosEmFalta(entidade) : [], leituraConfigurada(), sharepointConfigurado(),
  ]);
  // A pesquisa procura no nome da obra, empresa ou trabalhador, no tipo e na descrição.
  const procura = palavras(q);
  const tem = (...t: (string | null)[]) => { const x = palavras(t.filter(Boolean).join(" ")).join(" "); return procura.every((w) => x.includes(w)); };
  const emFaltaVistos = emFalta.filter((x) => tem(x.entidade_nome, x.empresa_nome, x.tipo));
  const vistos = docs.filter((d) => tem(d.entidade_nome, d.empresa_nome, d.tipo, d.descricao));
  // Os inativos (substituídos por um mais recente) só aparecem no seu filtro e não contam para os alertas.
  const comEstado = vistos.filter((d) => d.ativo).map((d) => ({ ...d, estado: estadoDocumento(d.data_validade, undefined, d.dias_aviso) }));
  const conta = (e: EstadoDoc) => comEstado.filter((d) => d.estado === e).length;
  const mostrados = filtro === "inativos" ? vistos.filter((d) => !d.ativo) : comEstado.filter((d) =>
    filtro === "todos" ? true : filtro === "atencao" ? d.estado === "expirado" || d.estado === "a_expirar" : d.estado === filtro);

  // Por subempreiteiro: onde há documentos expirados ou a expirar (empresa e os seus trabalhadores).
  const porEmpresa = new Map<string, { nome: string; expirados: number; a_expirar: number }>();
  for (const d of comEstado) {
    if (!d.empresa_id || (d.estado !== "expirado" && d.estado !== "a_expirar")) continue;
    const x = porEmpresa.get(d.empresa_id) ?? { nome: d.empresa_nome ?? "", expirados: 0, a_expirar: 0 };
    if (d.estado === "expirado") x.expirados++; else x.a_expirar++;
    porEmpresa.set(d.empresa_id, x);
  }

  const donos: Dono[] = todos
    ? [
        ...obras.map((o) => ({ entidade: "obra" as const, id: o.id, nome: `${o.codigo} · ${o.nome}` })),
        ...subs.map((e) => ({ entidade: "subempreiteiro" as const, id: e.id, nome: e.nome })),
        ...pessoas.map((p) => ({ entidade: "trabalhador" as const, id: p.id, nome: p.empresa ? `${p.nome} (${p.empresa})` : p.nome })),
      ]
    : [{ entidade: "trabalhador", id: s.colaborador.id, nome: s.colaborador.nome }];
  const podeJuntar = todos ? podeTodos(s, "qas", "criar") : pode(s, "qas", "criar", s.colaborador.id);
  const link = (e: string, de: Entidade | null = entidade ?? null) => `/documentos?estado=${e}${de ? `&de=${de}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const para = typeof sp.para === "string" && donos.some((d) => `${d.entidade}:${d.id}` === sp.para) ? sp.para : "";
  const nomePara = donos.find((d) => `${d.entidade}:${d.id}` === para)?.nome;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{todos ? "Documentação e Registos" : "Os meus documentos"}</h1>

      {podeJuntar && (
        <section className="cartao space-y-3">
          <h2 className="font-semibold">Juntar documentos{nomePara && ` de ${nomePara}`}</h2>
          {todos && !para && <p className="text-sm text-muted">De obras, empresas e trabalhadores.</p>}
          {para && <Link href="/documentos" className="text-sm text-brand-ink hover:underline">Juntar de outra obra, empresa ou trabalhador</Link>}
          <JuntarDocumentos key={para} tipos={tipos} donos={para ? donos.filter((d) => `${d.entidade}:${d.id}` === para) : donos} leituraAtiva={leituraAtiva} guardaFicheiros={guardaFicheiros} />
        </section>
      )}

      <div className={`grid grid-cols-2 gap-3 ${todos ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
        {todos && (
          <Link href={link("em_falta")} className="cartao block hover:bg-brand-tint/40">
            <div className="text-xs text-muted">Obrigatórios em falta</div><div className="text-2xl font-bold text-negative tabular-nums">{emFaltaVistos.length}</div>
          </Link>
        )}
        <Link href={link("expirado")} className="cartao block hover:bg-brand-tint/40">
          <div className="text-xs text-muted">Expirados</div><div className="text-2xl font-bold text-negative tabular-nums">{conta("expirado")}</div>
        </Link>
        <Link href={link("a_expirar")} className="cartao block hover:bg-brand-tint/40">
          <div className="text-xs text-muted">A expirar (dentro do aviso do tipo)</div><div className="text-2xl font-bold text-warning tabular-nums">{conta("a_expirar")}</div>
        </Link>
        <Link href={link("todos")} className="cartao block hover:bg-brand-tint/40">
          <div className="text-xs text-muted">Em dia</div><div className="text-2xl font-bold text-positive tabular-nums">{conta("ok")}</div>
        </Link>
      </div>

      {todos && (
        <form className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="estado" value={filtro} />{entidade && <input type="hidden" name="de" value={entidade} />}
          <input name="q" defaultValue={q} placeholder="Obra, empresa, trabalhador ou tipo de documento" aria-label="Procurar documentos" className="campo max-w-sm" />
          <button className="btn-sec">Procurar</button>
          {q && <Link href={`/documentos?estado=${filtro}${entidade ? `&de=${entidade}` : ""}`} className="text-sm text-brand-ink hover:underline">Limpar</Link>}
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {Object.entries(FILTROS).filter(([k]) => todos || k !== "em_falta").map(([k, r]) => (
          <Link key={k} href={link(k)} className={`rounded-full px-3 py-1 ${filtro === k ? "bg-brand text-ink font-semibold" : "bg-surface-200 border border-line-strong"}`}>{r}</Link>
        ))}
        {todos && (
          <>
            <span className="mx-2 text-muted/70">|</span>
            <Link href={link(filtro, null)} className={`rounded-full px-3 py-1 ${!entidade ? "bg-ink text-white" : "bg-surface-200 border border-line-strong"}`}>Todos</Link>
            {Object.entries(NOMES_ENTIDADE).map(([k, r]) => (
              <Link key={k} href={link(filtro, k as Entidade)} className={`rounded-full px-3 py-1 ${entidade === k ? "bg-ink text-white" : "bg-surface-200 border border-line-strong"}`}>{r}</Link>
            ))}
          </>
        )}
      </div>

      {todos && porEmpresa.size > 0 && (
        <div className="cartao space-y-2">
          <h2 className="font-semibold">Subempreiteiros com documentos por tratar</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {[...porEmpresa.entries()].sort((a, b) => b[1].expirados - a[1].expirados).map(([id, x]) => (
              <li key={id}>
                <Link href={`/empresas/${id}`} className="inline-flex gap-1 rounded-md border border-line px-2 py-1 hover:bg-brand-tint/40">
                  {x.nome}
                  {x.expirados > 0 && <span className="text-negative">{x.expirados} exp.</span>}
                  {x.a_expirar > 0 && <span className="text-warning">{x.a_expirar} a exp.</span>}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="cartao overflow-x-auto">
        {todos && filtro === "em_falta" ? (
          <table className="tabela">
            <thead><tr><th>De quem</th><th>Tipo</th><th>Documento em falta</th>{podeJuntar && <th />}</tr></thead>
            <tbody>
              {emFaltaVistos.map((x) => (
                <tr key={`${x.entidade_id}-${x.tipo}`}>
                  <td><Link href={`/${FICHA[x.entidade]}/${x.entidade_id}`} className="text-brand-ink hover:underline">{x.entidade_nome}</Link>{x.empresa_nome && <div className="text-xs text-muted">{x.empresa_nome}</div>}</td>
                  <td className="text-xs">{NOMES_ENTIDADE[x.entidade]}</td><td>{x.tipo}</td>
                  {podeJuntar && <td><Link href={`/documentos?estado=em_falta&para=${x.entidade}:${x.entidade_id}`} className="text-xs text-brand-ink hover:underline">Juntar</Link></td>}
                </tr>
              ))}
              {!emFaltaVistos.length && <tr><td colSpan={4} className="text-sm text-muted">Nenhum documento obrigatório em falta. Os obrigatórios definem-se em Tipos de Documentos.</td></tr>}
            </tbody>
          </table>
        ) : <TabelaDocumentos docs={mostrados} comDono={todos} apagar={podeJuntar} />}
      </div>

    </div>
  );
}
