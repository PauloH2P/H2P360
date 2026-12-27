import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { listaObras } from "@/lib/dados/compras";
import { listarDocs, listarTipos } from "@/lib/dados/docs";
import { ESTADOS_DOC, NATUREZAS, eNatureza, numeroDoc } from "@/lib/documentos";
import { euro } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { Chip, EstadoDoc } from "@/components/Compras";

const data = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const uid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : undefined);

/** PRODUÇÃO > Documentos: os tipos ativos em Conf. Documentos (requisições, encomendas e faturas de compra), por obra. */
export default async function DocumentosEmitidosPage({ searchParams }: PageProps<"/documentos-emitidos">) {
  const s = await getSessao();
  const verReq = pode(s, "requisicoes", "ver");
  const verEnc = pode(s, "encomendas", "ver");
  if (!verReq && !verEnc) redirect("/");
  const sp = await searchParams;
  const natureza = eNatureza(sp.natureza) ? sp.natureza : undefined;
  const estado = typeof sp.estado === "string" && (sp.estado in ESTADOS_DOC || sp.estado === "todos") ? sp.estado : "todos";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const f = { natureza, estado, q, tipoId: uid(sp.tipo), obraId: uid(sp.obra), de: data(sp.de), ate: data(sp.ate) };
  const [lista, tipos, obras] = await Promise.all([listarDocs(s, { ...f, soTiposAtivos: true }), listarTipos(true), listaObras()]);
  const qs = (m: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ natureza, estado: estado === "todos" ? undefined : estado, q: q || undefined, tipo: f.tipoId, obra: f.obraId, de: f.de, ate: f.ate, ...m })) if (v) p.set(k, v);
    return p.toString();
  };
  const naturezas = (Object.keys(NATUREZAS) as (keyof typeof NATUREZAS)[]).filter((n) => (n === "requisicao" ? verReq : verEnc) && tipos.some((t) => t.natureza === n));
  const podeCriar = pode(s, "encomendas", "criar") || pode(s, "requisicoes", "criar");
  const total = lista.filter((d) => d.estado !== "anulado").reduce((t, d) => t + d.total_liquido, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{natureza === "requisicao" ? "Requisições" : "Documentos"}</h1>
        <div className="flex gap-2">
          <Link href={`/documentos-emitidos?${qs({})}`} className="btn-sec">Atualizar</Link>
          {pode(s, "encomendas", "exportar") && <a href={`/documentos-emitidos/exportar?${qs({})}`} className="btn-sec">Exportar Excel</a>}
          {podeCriar && <Link href={`/documentos-emitidos/novo${natureza ? `?natureza=${natureza}` : ""}${f.obraId ? `${natureza ? "&" : "?"}obra=${f.obraId}` : ""}`} className="btn">+ Novo documento</Link>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Chip href={`/documentos-emitidos?${qs({ natureza: undefined, tipo: undefined })}`} ativo={!natureza}>Todos os tipos</Chip>
        {naturezas.map((n) => <Chip key={n} href={`/documentos-emitidos?${qs({ natureza: n, tipo: undefined })}`} ativo={natureza === n}>{NATUREZAS[n]}</Chip>)}
      </div>
      <div className="flex flex-wrap gap-2">
        {(["todos", ...Object.keys(ESTADOS_DOC)] as string[]).map((e) => (
          <Chip key={e} href={`/documentos-emitidos?${qs({ estado: e === "todos" ? undefined : e })}`} ativo={estado === e}>
            {e === "todos" ? "Todos" : ESTADOS_DOC[e as keyof typeof ESTADOS_DOC] + "s"}
          </Chip>
        ))}
      </div>
      <form method="get" className="flex flex-wrap gap-2">
        {natureza && <input type="hidden" name="natureza" value={natureza} />}
        {estado !== "todos" && <input type="hidden" name="estado" value={estado} />}
        <input name="q" defaultValue={q} placeholder="Pesquisar por n.º, obra, entidade ou observações" className="campo max-w-sm" aria-label="Pesquisar" />
        <select name="obra" defaultValue={f.obraId ?? ""} className="campo w-56" aria-label="Obra">
          <option value="">Todas as obras</option>
          {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
        </select>
        <select name="tipo" defaultValue={f.tipoId ?? ""} className="campo w-56" aria-label="Tipo de documento">
          <option value="">Todos os documentos</option>
          {tipos.filter((t) => !natureza || t.natureza === natureza).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
        <input type="date" name="de" defaultValue={f.de} className="campo w-40" aria-label="De" />
        <input type="date" name="ate" defaultValue={f.ate} className="campo w-40" aria-label="Até" />
        <button className="btn-sec">Pesquisar</button>
      </form>

      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>N.º</th><th>Data</th><th>Documento</th><th>Obra</th><th>Entidade</th><th>Estado</th><th className="text-right">Total líquido</th></tr></thead>
          <tbody>
            {lista.map((d) => (
              <tr key={d.id} className="hover:bg-brand-tint/40">
                <td className="whitespace-nowrap"><Link href={`/documentos-emitidos/${d.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{numeroDoc(d.tipo_codigo, d.serie, d.numero)}</Link></td>
                <td className="whitespace-nowrap text-sm">{dataPt(d.data)}</td>
                <td className="text-sm">{d.tipo_nome}</td>
                <td className="whitespace-nowrap font-mono text-xs">{d.obra_codigo}</td>
                <td className="text-sm">{d.entidade ?? <span className="text-muted">interno</span>}</td>
                <td className="whitespace-nowrap"><EstadoDoc estado={d.estado} />{d.estado === "fechado" && d.pendentes > 0 && <span className="ml-1 text-xs text-warning">{d.pendentes} pend.</span>}
                  {d.natureza === "transporte" && d.estado === "fechado" && (d.at_codigo ? <div className="font-mono text-xs text-muted">AT {d.at_codigo}</div> : <span className="ml-1 text-xs text-warning">sem código AT</span>)}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{euro(d.total_liquido)}</td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={7} className="text-center text-sm text-muted">Nenhum documento encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted">{lista.length} documentos · {euro(total)} sem IVA (sem anulados)</p>
    </div>
  );
}
