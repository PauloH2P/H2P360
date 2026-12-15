import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ESTADOS_VIATURA, Km, MESES, TIPOS_EVENTO, alertasViatura } from "@/lib/frota";
import { dataPt } from "@/lib/tipos";
import { Alertas } from "@/components/Alertas";
import { FormEvento, FormTroca, FormViatura } from "@/components/FormsViatura";

type Evento = { id: number; tipo: string; data: string; km: number | null; custo: number | null; descricao: string | null; autor: { nome: string } | null };
type Mov = { id: number; data: string; para_texto: string | null; km: number | null; notas: string | null; autor: { nome: string } | null };

export default async function ViaturaPage({ params, searchParams }: PageProps<"/viaturas/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const verKm = sp.km === "1";
  const s = await getSessao();
  const supabase = await createClient();

  let evq = supabase
    .from("eventos_viatura")
    .select("id, tipo, data, km, custo, descricao, autor:colaboradores!criado_por(nome)")
    .eq("viatura_id", id)
    .order("data", { ascending: false })
    .order("id", { ascending: false })
    .limit(verKm ? 500 : 100);
  if (!verKm) evq = evq.neq("tipo", "km");

  const [{ data: v }, { data: eventos }, { data: movs }, { data: colaboradores }, { data: ultimosKm }] = await Promise.all([
    supabase.from("viaturas").select("*, colaborador:colaboradores(id, nome)").eq("id", id).maybeSingle(),
    evq.returns<Evento[]>(),
    supabase
      .from("movimentos_viatura")
      .select("id, data, para_texto, km, notas, autor:colaboradores!criado_por(nome)")
      .eq("viatura_id", id)
      .order("data", { ascending: false })
      .order("id", { ascending: false })
      .limit(30)
      .returns<Mov[]>(),
    supabase.rpc("lista_colaboradores"),
    supabase.from("eventos_viatura").select("data, km").eq("viatura_id", id).eq("tipo", "km").order("data", { ascending: false }).limit(1),
  ]);
  if (!v) notFound();
  const alertas = alertasViatura(v);
  const podeGerir = s.admin || v.colaborador?.id === s.colaborador.id;
  const custoTotal = (eventos ?? []).reduce((t, e) => t + (Number(e.custo) || 0), 0);

  const info: [string, string][] = [
    ["Km atuais", Km(v.km_atual) + (ultimosKm?.[0] ? ` (registo de ${dataPt(ultimosKm[0].data)})` : "")],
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
      <Link href="/viaturas" className="text-sm text-marca hover:underline">← Viaturas</Link>
      <div>
        <h1 className="font-mono text-2xl font-bold">{v.matricula}</h1>
        <p className="text-slate-600">
          {v.marca} {v.modelo} ·{" "}
          {v.colaborador ? <>com <strong>{v.colaborador.nome}</strong></> : <>no(a) <strong>{v.localizacao ?? "—"}</strong></>}
          {v.atribuida_em && <> desde {dataPt(v.atribuida_em)}</>}
        </p>
        <div className="mt-2"><Alertas alertas={alertas} /></div>
      </div>

      <div className="cartao">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {info.map(([k, val]) => (
            <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd>{val}</dd></div>
          ))}
        </dl>
        {v.notas && <p className="mt-3 text-sm text-slate-600">{v.notas}</p>}
      </div>

      {podeGerir && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="cartao">
            <h2 className="mb-3 font-semibold">Registar km ou evento</h2>
            <FormEvento viaturaId={v.id} kmAtual={v.km_atual} />
          </div>
          <div className="cartao">
            <h2 className="mb-3 font-semibold">Passar a viatura</h2>
            <FormTroca viaturaId={v.id} colaboradores={(colaboradores ?? []) as { id: string; nome: string }[]} atualId={v.colaborador?.id ?? null} kmAtual={v.km_atual} />
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="cartao">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Eventos</h2>
            <Link href={`/viaturas/${v.id}${verKm ? "" : "?km=1"}`} className="text-xs text-marca hover:underline">
              {verKm ? "Esconder registos de km" : "Mostrar registos de km"}
            </Link>
          </div>
          {custoTotal > 0 && <p className="mb-2 text-xs text-slate-500">Custos registados: {custoTotal.toLocaleString("pt-PT", { style: "currency", currency: "EUR" })}</p>}
          <ol className="space-y-2 text-sm">
            {(eventos ?? []).map((e) => (
              <li key={e.id} className="border-l-2 border-marca/30 pl-3">
                <div className="text-xs text-slate-500">
                  {dataPt(e.data)}{e.km ? ` · ${Km(e.km)}` : ""}{e.autor && ` · ${e.autor.nome}`}
                </div>
                <div>
                  <strong>{TIPOS_EVENTO[e.tipo] ?? e.tipo}</strong>
                  {e.custo ? ` · ${Number(e.custo).toLocaleString("pt-PT", { style: "currency", currency: "EUR" })}` : ""}
                </div>
                {e.descricao && e.descricao !== "Importado do Excel" && <div className="text-slate-600">{e.descricao}</div>}
              </li>
            ))}
            {!eventos?.length && <li className="text-slate-500">Sem eventos.</li>}
          </ol>
        </div>
        <div className="cartao">
          <h2 className="mb-3 font-semibold">Quem teve a viatura</h2>
          <ol className="space-y-2 text-sm">
            {(movs ?? []).map((m) => (
              <li key={m.id} className="border-l-2 border-slate-200 pl-3">
                <div className="text-xs text-slate-500">{dataPt(m.data)}{m.km ? ` · ${Km(m.km)}` : ""}{m.autor && ` · registado por ${m.autor.nome}`}</div>
                <div>{m.para_texto ?? "—"}</div>
                {m.notas && m.notas !== "Importado do Excel" && <div className="text-slate-600">{m.notas}</div>}
              </li>
            ))}
          </ol>
        </div>
      </div>

      {s.admin && (
        <details className="cartao">
          <summary className="cursor-pointer font-semibold">Editar dados da viatura</summary>
          <div className="mt-4"><FormViatura v={v} /></div>
        </details>
      )}
    </div>
  );
}
