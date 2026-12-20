import Link from "next/link";
import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { NOMES_ENTIDADE, eEntidade, listarDocumentos, pessoasParaDocumentos, tiposDocumento } from "@/lib/dados/documentos";
import { NOMES_ESTADO_DOC, estadoDocumento, type EstadoDoc } from "@/lib/obras";
import { FormDocumento, type Dono } from "@/components/FormsObras";
import { TabelaDocumentos } from "@/components/Documentos";

const FILTROS: Record<string, string> = { atencao: "Expirados e a expirar", expirado: NOMES_ESTADO_DOC.expirado, a_expirar: NOMES_ESTADO_DOC.a_expirar, todos: "Todos" };

export default async function DocumentosPage({ searchParams }: PageProps<"/documentos">) {
  const s = await exigir("qas", "ver", "proprio");
  const todos = podeTodos(s, "qas", "ver");
  const sp = await searchParams;
  const filtro = typeof sp.estado === "string" && sp.estado in FILTROS ? sp.estado : "atencao";
  const entidade = eEntidade(sp.de) ? sp.de : undefined;
  const [docs, tipos, pessoas] = await Promise.all([
    listarDocumentos({ soColaborador: todos ? undefined : s.colaborador.id, entidade }),
    tiposDocumento(),
    todos && podeTodos(s, "qas", "criar") ? pessoasParaDocumentos() : [],
  ]);
  const comEstado = docs.map((d) => ({ ...d, estado: estadoDocumento(d.data_validade, undefined, d.dias_aviso) }));
  const conta = (e: EstadoDoc) => comEstado.filter((d) => d.estado === e).length;
  const mostrados = comEstado.filter((d) =>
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
    ? pessoas.map((p) => ({ entidade: "trabalhador" as const, id: p.id, nome: p.empresa ? `${p.nome} (${p.empresa})` : p.nome }))
    : [{ entidade: "trabalhador", id: s.colaborador.id, nome: s.colaborador.nome }];
  const podeJuntar = todos ? podeTodos(s, "qas", "criar") : pode(s, "qas", "criar", s.colaborador.id);
  const link = (e: string, de = entidade) => `/documentos?estado=${e}${de ? `&de=${de}` : ""}`;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{todos ? "Documentos e registos" : "Os meus documentos"}</h1>

      <div className="grid gap-3 sm:grid-cols-3">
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

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {Object.entries(FILTROS).map(([k, r]) => (
          <Link key={k} href={link(k)} className={`rounded-full px-3 py-1 ${filtro === k ? "bg-brand text-ink font-semibold" : "bg-surface-200 border border-line-strong"}`}>{r}</Link>
        ))}
        {todos && (
          <>
            <span className="mx-2 text-muted/70">|</span>
            <Link href={link(filtro, undefined)} className={`rounded-full px-3 py-1 ${!entidade ? "bg-ink text-white" : "bg-surface-200 border border-line-strong"}`}>Todos</Link>
            {Object.entries(NOMES_ENTIDADE).map(([k, r]) => (
              <Link key={k} href={link(filtro, k as typeof entidade)} className={`rounded-full px-3 py-1 ${entidade === k ? "bg-ink text-white" : "bg-surface-200 border border-line-strong"}`}>{r}</Link>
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

      <div className="cartao">
        <TabelaDocumentos docs={mostrados} comDono={todos} apagar={podeJuntar} />
      </div>

      {podeJuntar && (
        <div className="cartao space-y-3">
          <h2 className="font-semibold">Registar documento de um trabalhador</h2>
          <p className="text-xs text-muted">Os documentos das obras e dos subempreiteiros registam-se na ficha da obra ou do subempreiteiro.</p>
          <FormDocumento tipos={tipos} donos={donos} />
        </div>
      )}
    </div>
  );
}
