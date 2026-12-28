import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listarMapas } from "@/lib/dados/mapas";
import { listarHistorico } from "@/lib/dados/compras-historico";
import { comprasPorPeriodo, listarDocsCompra, type LinhaCompras } from "@/lib/dados/financeiro";
import { pode } from "@/lib/permissoes";
import { listaObras } from "@/lib/dados/compras";
import { euro } from "@/lib/compras";
import { numeroDoc } from "@/lib/documentos";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Pilula, hojePt, lerId, lerTexto } from "@/components/Campos";
import { ESTADOS_FILTRO_MAPA, FiltroMapas } from "@/components/FiltroMapas";
import { TabelaMapas } from "@/components/TabelaMapas";
import { FiltroPeriodo, Grelha, NomeObra, Separadores, Valor, lerPeriodo, ligacao, mesCurto, nomePeriodo } from "@/components/Financeiro";

const VALORES = { encomendas: "Notas de encomenda", faturas: "Faturas de compra", secos: "Secos" } as const;
type Medida = keyof typeof VALORES;
const VISTAS = { resumo: "Resumo por obra", ...VALORES, mapas: "Mapas comparativos" } as const;

/** FINANCEIRO > Compras: encomendas, faturas de compra e secos de cada obra, por mês e ano. O separador Mapas comparativos é o antigo ficheiro COMPRAS. */
export default async function ComprasPage({ searchParams }: PageProps<"/compras">) {
  const s = await exigir("mapas", "ver");
  const sp = await searchParams;
  const ver = typeof sp.ver === "string" && Object.hasOwn(VISTAS, sp.ver) ? (sp.ver as keyof typeof VISTAS) : "resumo";
  const obra = lerId(sp.obra), hoje = hojePt(), periodo = lerPeriodo(sp, hoje);
  const obras = await listaObras();
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Compras">{ver === "mapas" && pode(s, "utilizadores", "gerir") && <Link href="/compras/importar" className="btn-sec">Importar histórico</Link>}</Cabecalho>
      <Separadores rotulo="Vistas de compras" atual={ver} opcoes={Object.entries(VISTAS).map(([v, r]) => ({ v, r, href: ligacao("/compras", { ver: v === "resumo" ? null : v, ano: v === "mapas" ? null : periodo.ano ?? "todos", obra }) }))} />
      {ver === "mapas" ? <Mapas sp={sp} obra={obra} obras={obras} /> : (
        <>
          <FiltroPeriodo ocultos={{ ver: ver === "resumo" ? null : ver }} periodo={periodo} comMes={ver === "resumo"} obras={obras} obra={obra} hoje={hoje} />
          {ver === "resumo" ? <Resumo periodo={periodo} obra={obra} /> : <PorPeriodo medida={ver} ano={periodo.ano} obra={obra} />}
        </>
      )}
    </div>
  );
}

const total = (l: LinhaCompras[], k: Medida) => l.reduce((t, x) => t + x[k], 0);

async function Resumo({ periodo, obra }: { periodo: { ano: number | null; mes: number | null }; obra?: string }) {
  const [linhas, docs] = await Promise.all([comprasPorPeriodo(periodo, obra), listarDocsCompra(periodo, obra)]);
  const porObra = new Map<string, LinhaCompras>();
  for (const l of linhas) {
    const x = porObra.get(l.obra_id);
    porObra.set(l.obra_id, x ? { ...x, encomendas: x.encomendas + l.encomendas, faturas: x.faturas + l.faturas, secos: x.secos + l.secos } : l);
  }
  const rows = [...porObra.values()];
  return (
    <>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Obra</th>{Object.values(VALORES).map((r) => <th key={r} className="text-right">{r}</th>)}</tr></thead>
          <tbody>
            {rows.map((l) => <tr key={l.obra_id}><td><NomeObra id={l.obra_id} codigo={l.obra} nome={l.obra_nome} /></td><Valor v={l.encomendas} /><Valor v={l.faturas} /><Valor v={l.secos} /></tr>)}
            {!rows.length && <tr><td colSpan={4} className="text-sm text-muted">Sem encomendas, faturas de compra nem secos em {nomePeriodo(periodo)}.</td></tr>}
          </tbody>
          {rows.length > 0 && <tfoot><tr className="font-semibold"><td>Total ({rows.length})</td><Valor v={total(rows, "encomendas")} /><Valor v={total(rows, "faturas")} /><Valor v={total(rows, "secos")} /></tr></tfoot>}
        </table>
      </div>
      <section className="space-y-2">
        <h2 className="font-semibold">Notas de encomenda e faturas de compra de {nomePeriodo(periodo)}</h2>
        <div className="cartao overflow-x-auto p-0">
          <table className="tabela">
            <thead><tr><th>Documento</th><th>Data</th><th>Obra</th><th>Fornecedor</th><th className="text-right">Valor</th><th>Fatura de compra</th></tr></thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td><Link href={`/documentos-emitidos/${d.id}`} className="whitespace-nowrap text-brand-ink hover:underline">{numeroDoc(d.tipo, d.serie, d.numero)}</Link></td>
                  <td className="whitespace-nowrap text-xs">{dataPt(d.data)}</td><td className="font-mono">{d.obra}</td><td>{d.fornecedor ?? "—"}</td><Valor v={d.valor} />
                  <td>{d.natureza === "fatura" ? <span className="text-muted">—</span> : d.por_faturar <= 0 ? <Pilula cor="ok">Faturada</Pilula> : <Pilula cor="aviso">{d.por_faturar < d.valor ? `Faltam ${euro(d.por_faturar)}` : "Sem fatura"}</Pilula>}</td>
                </tr>
              ))}
              {!docs.length && <tr><td colSpan={6} className="text-sm text-muted">Nenhum documento fechado neste período.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <p className="text-xs text-muted">
        Valores sem IVA. Encomendas e faturas de compra: documentos fechados, pela data do documento{docs.length === 500 && " (a lista mostra os 500 mais recentes)"}. Secos: mapas comparativos e histórico do COMPRAS, pela data da
        adjudicação; os que não têm data só aparecem em Todos os anos.
      </p>
    </>
  );
}

async function PorPeriodo({ medida, ano, obra }: { medida: Medida; ano: number | null; obra?: string }) {
  const linhas = (await comprasPorPeriodo({ ano, mes: null }, obra)).filter((l) => l[medida] !== 0);
  const colunas = ano ? Array.from({ length: 12 }, (_, i) => ({ k: `${ano}-${String(i + 1).padStart(2, "0")}`, r: mesCurto(i + 1) }))
    : [...new Set(linhas.map((l) => l.periodo ?? "sem"))].sort().map((k) => ({ k, r: k === "sem" ? "Sem data" : k }));
  const porObra = new Map<string, { l: LinhaCompras; valores: Record<string, number> }>();
  for (const l of linhas) {
    const x = porObra.get(l.obra_id) ?? { l, valores: {} };
    x.valores[l.periodo ?? "sem"] = l[medida];
    porObra.set(l.obra_id, x);
  }
  return (
    <>
      <Grelha colunas={colunas} vazio={`Sem valores em ${ano ?? "nenhum ano"}.`}
        linhas={[...porObra.values()].map(({ l, valores }) => ({ chave: l.obra_id, obra: <NomeObra id={l.obra_id} codigo={l.obra} nome={l.obra_nome} />, valores }))} />
      <p className="text-xs text-muted">Valores sem IVA, arredondados ao euro.{medida === "secos" && ano ? " Os secos sem data de adjudicação só aparecem em Todos os anos." : ""}</p>
    </>
  );
}

async function Mapas({ sp, obra, obras }: { sp: Record<string, string | string[] | undefined>; obra?: string; obras: { id: string; codigo: string; nome: string }[] }) {
  const q = lerTexto(sp.q);
  const estado = typeof sp.estado === "string" && sp.estado in ESTADOS_FILTRO_MAPA ? sp.estado : undefined;
  const f = { obraId: obra, estado, q: q || undefined };
  const [mapas, historico] = await Promise.all([listarMapas(f), listarHistorico(f)]);
  return (
    <>
      <FiltroMapas base="/compras" ver="mapas" obras={obras} obra={obra} estado={estado} q={q} />
      <TabelaMapas mapas={[...mapas, ...historico]} compras />
      <p className="text-xs text-muted">Diferenças positivas são poupança face ao seco e ao objetivo. Os totais das diferenças contam só o que está adjudicado. As linhas &quot;histórico&quot; vêm do ficheiro COMPRAS; as riscadas estão anuladas e não contam.</p>
    </>
  );
}
