import Link from "next/link";
import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { listaFornecedores, listaObras, listarEncomendas } from "@/lib/dados/compras";
import { ESTADOS_ENCOMENDA, alertasEncomenda, euro, numeroEncomenda } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { Chip, EstadoEncomenda, Pilulas } from "@/components/Compras";

const data = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const id = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : undefined);

export default async function EncomendasPage({ searchParams }: PageProps<"/encomendas">) {
  const s = await exigir("encomendas", "ver", "proprio");
  const todas = podeTodos(s, "encomendas", "ver");
  const sp = await searchParams;
  const estado = typeof sp.estado === "string" && (sp.estado in ESTADOS_ENCOMENDA || sp.estado === "abertas" || sp.estado === "todas") ? sp.estado : "abertas";
  const f = {
    obraId: id(sp.obra), fornecedorId: id(sp.fornecedor), de: data(sp.de), ate: data(sp.ate),
    aZero: sp.zero === "1", estado: estado === "todas" ? undefined : estado, criadoPor: todas ? undefined : s.colaborador.id,
  };
  const [lista, obras, fornecedores] = await Promise.all([listarEncomendas(f), listaObras(), listaFornecedores()]);
  const linhas = lista.map((e) => ({ ...e, alertas: alertasEncomenda(e) }));
  const total = lista.filter((e) => e.estado !== "anulada").reduce((t, e) => t + e.total, 0);
  const qs = (mais: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const base = { obra: f.obraId, fornecedor: f.fornecedorId, de: f.de, ate: f.ate, estado, zero: f.aZero ? "1" : undefined, ...mais };
    for (const [k, v] of Object.entries(base)) if (v) p.set(k, v);
    return p.toString();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{todas ? "Encomendas" : "As minhas encomendas"}</h1>
        <div className="flex gap-2">
          {pode(s, "encomendas", "exportar") && <a href={`/encomendas/exportar?${qs({})}`} className="btn-sec">Exportar Excel</a>}
          {pode(s, "encomendas", "criar") && <Link href="/encomendas/nova" className="btn">+ Nova encomenda</Link>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {["abertas", ...Object.keys(ESTADOS_ENCOMENDA), "todas"].map((e) => (
          <Chip key={e} href={`/encomendas?${qs({ estado: e })}`} ativo={estado === e}>
            {e === "abertas" ? "Em aberto" : e === "todas" ? "Todas" : ESTADOS_ENCOMENDA[e]}
          </Chip>
        ))}
        <span className="mx-1 text-muted/70">|</span>
        <Link href={`/encomendas?${qs({ zero: f.aZero ? undefined : "1" })}`}
          className={`rounded-full px-3 py-1 text-sm ${f.aZero ? "bg-ink text-white" : "bg-negative-tint text-negative border border-negative/30"}`}>
          A 0 €
        </Link>
      </div>

      <form className="cartao grid gap-3 sm:grid-cols-5" method="get">
        <input type="hidden" name="estado" value={estado} />
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="f-obra">Obra</label>
          <select id="f-obra" name="obra" defaultValue={f.obraId ?? ""} className="campo">
            <option value="">Todas</option>
            {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="f-forn">Fornecedor</label>
          <select id="f-forn" name="fornecedor" defaultValue={f.fornecedorId ?? ""} className="campo">
            <option value="">Todos</option>
            {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="f-de">De</label>
          <input id="f-de" name="de" type="date" defaultValue={f.de} className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="f-ate">Até</label>
          <input id="f-ate" name="ate" type="date" defaultValue={f.ate} className="campo" />
        </div>
        <div className="flex gap-2 sm:col-span-5">
          <button className="btn-sec">Filtrar</button>
          <Link href="/encomendas" className="px-2 py-2 text-sm text-muted underline">Limpar</Link>
          <span className="ml-auto self-center text-sm tabular-nums">{lista.length} encomendas · <strong>{euro(total)}</strong></span>
        </div>
      </form>

      {/* Telemóvel: cartões */}
      <div className="space-y-2 md:hidden">
        {linhas.map((e) => (
          <Link key={e.id} href={`/encomendas/${e.id}`} className="cartao block space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold">{numeroEncomenda(e.ano, e.numero)}</span>
              <EstadoEncomenda estado={e.estado} />
            </div>
            <div className="text-sm">{e.fornecedor.nome}</div>
            <div className="flex justify-between text-xs text-muted">
              <span>{e.obra?.codigo ?? "Sem obra"} · {dataPt(e.data)}</span>
              <span className="font-semibold text-ink tabular-nums">{euro(e.total)}</span>
            </div>
            <Pilulas alertas={e.alertas} />
          </Link>
        ))}
      </div>

      {/* Computador: tabela */}
      <div className="cartao hidden overflow-x-auto p-0 md:block">
        <table className="tabela">
          <thead>
            <tr><th className="whitespace-nowrap">N.º</th><th>Data</th><th>Obra</th><th>Fornecedor</th><th>Estado</th>
              <th className="text-right">Total</th><th className="text-right">Recebido</th><th className="text-right">Faturado</th><th>Alertas</th></tr>
          </thead>
          <tbody>
            {linhas.map((e) => (
              <tr key={e.id} className="hover:bg-brand-tint/40">
                <td className="whitespace-nowrap"><Link href={`/encomendas/${e.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{numeroEncomenda(e.ano, e.numero)}</Link></td>
                <td className="whitespace-nowrap text-xs">{dataPt(e.data)}</td>
                <td className="whitespace-nowrap text-xs">{e.obra ? <span title={e.obra.nome}>{e.obra.codigo}</span> : <span className="text-muted">—</span>}</td>
                <td className="min-w-48">{e.fornecedor.nome}</td>
                <td><EstadoEncomenda estado={e.estado} /></td>
                <td className="whitespace-nowrap text-right tabular-nums">{euro(e.total)}</td>
                <td className="whitespace-nowrap text-right tabular-nums text-xs">{euro(e.recebido)}</td>
                <td className="whitespace-nowrap text-right tabular-nums text-xs">{euro(e.faturado)}</td>
                <td className="min-w-32"><Pilulas alertas={e.alertas} /></td>
              </tr>
            ))}
            {!linhas.length && <tr><td colSpan={9} className="text-center text-sm text-muted">Sem encomendas com estes filtros.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
