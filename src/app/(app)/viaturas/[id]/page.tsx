import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { eventosViatura, movimentosViatura, obterViatura, podeVerViatura, ultimoKm } from "@/lib/dados/viaturas";
import { sharepointConfigurado } from "@/lib/dados/sharepoint";
import { ESTADOS_VIATURA, Km, MESES, TIPOS_EVENTO, alertasViatura } from "@/lib/frota";
import { dataPt } from "@/lib/tipos";
import { Alertas } from "@/components/Alertas";
import { FormEvento, FormTroca, FormViatura } from "@/components/FormsViatura";

export default async function ViaturaPage({ params, searchParams }: PageProps<"/viaturas/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const verKm = sp.km === "1";
  const s = await exigir("frota", "ver", "proprio");
  const v = await obterViatura(id);
  // Com âmbito "próprio" só se vê a viatura atribuída a si.
  if (!v || !podeVerViatura(s, v)) notFound();
  const [eventos, movs, colaboradores, ultimo, ligada] = await Promise.all([
    eventosViatura(id, verKm), movimentosViatura(id), listaColaboradores(), ultimoKm(id), sharepointConfigurado(),
  ]);
  const alertas = alertasViatura(v);
  const podeGerir = pode(s, "frota", "editar", v.colaborador?.id ?? null);
  const verCustos = podeTodos(s, "custos", "ver");
  const custoTotal = eventos.reduce((t, e) => t + (Number(e.custo) || 0), 0);

  const info: [string, string][] = [
    ["Km atuais", Km(v.km_atual) + (ultimo ? ` (registo de ${dataPt(ultimo.data)})` : "")],
    ["Próxima revisão", Km(v.km_proxima_revisao)],
    ["Próxima IPO", dataPt(v.data_proxima_ipo)],
    ["Seguro", dataPt(v.data_seguro)],
    ["IUC", v.mes_iuc ? MESES[v.mes_iuc - 1] : "—"],
    ["Data da matrícula", dataPt(v.data_matricula)],
    ["Aquisição", `${dataPt(v.data_aquisicao)}${v.km_aquisicao ? ` · ${Km(v.km_aquisicao)}` : ""}`],
    ["Estado", ESTADOS_VIATURA[v.estado] ?? v.estado],
  ];

  return (
    <div className="space-y-4">
      <Link href="/viaturas" className="text-sm text-brand-ink hover:underline">← Viaturas</Link>
      <div>
        <h1 className="font-mono text-2xl font-bold">{v.matricula}</h1>
        <p className="text-muted">
          {v.marca} {v.modelo} ·{" "}
          {v.colaborador ? <>com <strong>{v.colaborador.nome}</strong></> : <>no(a) <strong>{v.localizacao ?? "—"}</strong></>}
          {v.atribuida_em && <> desde {dataPt(v.atribuida_em)}</>}
        </p>
        <Link href={`/etiquetas/viaturas?id=${v.id}`} className="text-sm text-brand-ink hover:underline">Etiqueta QR code</Link>
        {ligada && <> · <a href={`/pasta/viaturas/${v.id}`} target="_blank" rel="noopener noreferrer" className="text-sm text-brand-ink hover:underline">Pasta no SharePoint</a></>}
        <div className="mt-2"><Alertas alertas={alertas} /></div>
      </div>

      <div className="cartao">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {info.map(([k, val]) => (
            <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{val}</dd></div>
          ))}
        </dl>
        {v.notas && <p className="mt-3 text-sm text-muted">{v.notas}</p>}
      </div>

      {podeGerir && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="cartao">
            <h2 className="mb-3 font-semibold">Registar km ou evento</h2>
            <FormEvento viaturaId={v.id} kmAtual={v.km_atual} />
          </div>
          <div className="cartao">
            <h2 className="mb-3 font-semibold">Passar a viatura</h2>
            <FormTroca viaturaId={v.id} colaboradores={colaboradores} atualId={v.colaborador?.id ?? null} kmAtual={v.km_atual} />
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="cartao">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Eventos</h2>
            <Link href={`/viaturas/${v.id}${verKm ? "" : "?km=1"}`} className="text-xs text-brand-ink hover:underline">
              {verKm ? "Esconder registos de km" : "Mostrar registos de km"}
            </Link>
          </div>
          {verCustos && custoTotal > 0 && <p className="mb-2 text-xs text-muted">Custos registados: {custoTotal.toLocaleString("pt-PT", { style: "currency", currency: "EUR" })}</p>}
          <ol className="space-y-2 text-sm">
            {eventos.map((e) => (
              <li key={e.id} className="border-l-2 border-brand pl-3">
                <div className="text-xs text-muted">
                  {dataPt(e.data)}{e.km ? ` · ${Km(e.km)}` : ""}{e.autor && ` · ${e.autor.nome}`}
                </div>
                <div>
                  <strong>{TIPOS_EVENTO[e.tipo] ?? e.tipo}</strong>
                  {verCustos && e.custo ? ` · ${Number(e.custo).toLocaleString("pt-PT", { style: "currency", currency: "EUR" })}` : ""}
                </div>
                {e.descricao && e.descricao !== "Importado do Excel" && <div className="text-muted">{e.descricao}</div>}
              </li>
            ))}
            {!eventos?.length && <li className="text-muted">Sem eventos.</li>}
          </ol>
        </div>
        <div className="cartao">
          <h2 className="mb-3 font-semibold">Quem teve a viatura</h2>
          <ol className="space-y-2 text-sm">
            {movs.map((m) => (
              <li key={m.id} className="border-l-2 border-line pl-3">
                <div className="text-xs text-muted">{dataPt(m.data)}{m.km ? ` · ${Km(m.km)}` : ""}{m.autor && ` · registado por ${m.autor.nome}`}</div>
                <div>{m.para_texto ?? "—"}</div>
                {m.notas && m.notas !== "Importado do Excel" && <div className="text-muted">{m.notas}</div>}
              </li>
            ))}
          </ol>
        </div>
      </div>

      {podeTodos(s, "frota", "editar") && (
        <details className="cartao">
          <summary className="cursor-pointer font-semibold">Editar dados da viatura</summary>
          <div className="mt-4"><FormViatura v={v} /></div>
        </details>
      )}
    </div>
  );
}
