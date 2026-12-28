import Link from "next/link";
import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { listarViaturas } from "@/lib/dados/viaturas";
import { ESTADOS_VIATURA, Km, MESES, alertasViatura } from "@/lib/frota";
import { dataPt } from "@/lib/tipos";
import { Alertas } from "@/components/Alertas";
import { FormEvento, FormTroca } from "@/components/FormsViatura";

export default async function ViaturasPage({ searchParams }: PageProps<"/viaturas">) {
  const s = await exigir("frota", "ver", "proprio");
  const todas = podeTodos(s, "frota", "ver");
  const gerirMinha = pode(s, "frota", "editar", s.colaborador.id);
  const verColaborador = podeTodos(s, "trabalhadores", "ver");
  const sp = await searchParams;
  const estado = typeof sp.estado === "string" && (sp.estado in ESTADOS_VIATURA || sp.estado === "todas") ? sp.estado : "ativa";
  const soAlertas = sp.alertas === "1";
  const [viaturas, outros] = await Promise.all([
    listarViaturas(todas ? { estado: estado === "todas" ? undefined : estado } : { colaboradorId: s.colaborador.id }),
    listaColaboradores(),
  ]);
  const lista = viaturas.map((v) => ({ ...v, alertas: alertasViatura(v) }));

  if (!todas) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">A minha viatura</h1>
          <Link href="/ler-qr" className="btn-sec">Ler QR code</Link>
        </div>
        {lista.length === 0 && (
          <div className="cartao text-sm text-muted">Não tem nenhuma viatura atribuída neste momento.</div>
        )}
        {lista.map((v) => (
          <div key={v.id} className="space-y-3">
            <div className="cartao">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link href={`/viaturas/${v.id}`} className="text-xl font-bold hover:underline">{v.matricula}</Link>
                  <div className="text-sm text-muted">{v.marca} {v.modelo}</div>
                </div>
                <div className="text-right text-sm">
                  <div className="font-semibold">{Km(v.km_atual)}</div>
                  <div className="text-xs text-muted">próx. revisão aos {Km(v.km_proxima_revisao)}</div>
                </div>
              </div>
              <div className="mt-2"><Alertas alertas={v.alertas} /></div>
            </div>
            {gerirMinha && (
              <>
                <div className="cartao">
                  <h2 className="mb-3 font-semibold">Registar km ou evento</h2>
                  <FormEvento viaturaId={v.id} kmAtual={v.km_atual} />
                </div>
                <div className="cartao">
                  <h2 className="mb-3 font-semibold">Passar a viatura</h2>
                  <FormTroca viaturaId={v.id} colaboradores={outros} atualId={s.colaborador.id} kmAtual={v.km_atual} />
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    );
  }

  const trocar = podeTodos(s, "frota", "editar");
  const comAlerta = lista.filter((v) => v.alertas.length);
  const mostradas = soAlertas ? comAlerta : lista;
  const link = (e: string, a = soAlertas) => `/viaturas?estado=${e}${a ? "&alertas=1" : ""}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Viaturas</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/ler-qr" className="btn-sec">Ler QR code</Link>
          <Link href="/etiquetas/viaturas" className="btn-sec">Etiquetas QR</Link>
          {podeTodos(s, "frota", "criar") && <Link href="/viaturas/nova" className="btn">+ Nova viatura</Link>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {[...Object.keys(ESTADOS_VIATURA), "todas"].map((e) => (
          <Link key={e} href={link(e)} className={`rounded-full px-3 py-1 ${estado === e ? "bg-brand text-ink font-semibold" : "bg-surface-200 border border-line-strong"}`}>
            {ESTADOS_VIATURA[e] ?? "Todas"}
          </Link>
        ))}
        <span className="mx-2 text-muted/70">|</span>
        <Link href={link(estado, !soAlertas)} className={`rounded-full px-3 py-1 ${soAlertas ? "bg-ink text-white" : "bg-warning-tint border border-warning/40 text-warning"}`}>
          Com alertas ({comAlerta.length})
        </Link>
      </div>

      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead>
            <tr><th>Matrícula</th><th>Viatura</th><th>Com quem</th>{trocar && <th>Trocar</th>}<th>Km</th><th>Próx. revisão</th><th>IPO</th><th>IUC</th><th>Alertas</th></tr>
          </thead>
          <tbody>
            {mostradas.map((v) => (
              <tr key={v.id} className="hover:bg-brand-tint/40">
                <td><Link href={`/viaturas/${v.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{v.matricula}</Link></td>
                <td className="text-xs">{v.marca} {v.modelo}</td>
                <td>
                  {v.colaborador ? (
                    verColaborador
                      ? <Link href={`/colaboradores/${v.colaborador.id}`} className="hover:underline">{v.colaborador.nome}</Link>
                      : v.colaborador.nome
                  ) : <span className="text-muted">{v.localizacao ?? "—"}</span>}
                  <div className="text-xs text-muted/70">desde {dataPt(v.atribuida_em)}</div>
                </td>
                {trocar && <td className="min-w-64"><FormTroca viaturaId={v.id} colaboradores={outros} atualId={v.colaborador?.id ?? null} kmAtual={v.km_atual} compacto /></td>}
                <td className="whitespace-nowrap text-xs">{Km(v.km_atual)}</td>
                <td className="whitespace-nowrap text-xs">{Km(v.km_proxima_revisao)}</td>
                <td className="whitespace-nowrap text-xs">{dataPt(v.data_proxima_ipo)}</td>
                <td className="text-xs">{v.mes_iuc ? MESES[v.mes_iuc - 1] : "—"}</td>
                <td className="min-w-48"><Alertas alertas={v.alertas} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
