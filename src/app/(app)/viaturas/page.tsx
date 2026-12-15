import Link from "next/link";
import { getSessao } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ESTADOS_VIATURA, Km, MESES, alertasViatura } from "@/lib/frota";
import { dataPt } from "@/lib/tipos";
import { Alertas } from "@/components/Alertas";
import { FormEvento, FormTroca } from "@/components/FormsViatura";

type Viatura = {
  id: string; matricula: string; marca: string | null; modelo: string | null; km_atual: number | null;
  km_proxima_revisao: number | null; data_proxima_ipo: string | null; data_seguro: string | null; mes_iuc: number | null;
  estado: string; localizacao: string | null; atribuida_em: string | null;
  colaborador: { id: string; nome: string } | null;
};

export default async function ViaturasPage({ searchParams }: PageProps<"/viaturas">) {
  const s = await getSessao();
  const sp = await searchParams;
  const estado = typeof sp.estado === "string" ? sp.estado : "ativa";
  const soAlertas = sp.alertas === "1";
  const supabase = await createClient();

  let q = supabase
    .from("viaturas")
    .select("id, matricula, marca, modelo, km_atual, km_proxima_revisao, data_proxima_ipo, data_seguro, mes_iuc, estado, localizacao, atribuida_em, colaborador:colaboradores(id, nome)")
    .order("matricula");
  if (!s.admin) q = q.eq("colaborador_id", s.colaborador.id);
  else if (estado !== "todas") q = q.eq("estado", estado);

  const [{ data }, { data: colaboradores }] = await Promise.all([q.returns<Viatura[]>(), supabase.rpc("lista_colaboradores")]);
  const lista = (data ?? []).map((v) => ({ ...v, alertas: alertasViatura(v) }));
  const outros = (colaboradores ?? []) as { id: string; nome: string }[];

  if (!s.admin) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">A minha viatura</h1>
        {lista.length === 0 && (
          <div className="cartao text-sm text-slate-500">Não tem nenhuma viatura atribuída neste momento.</div>
        )}
        {lista.map((v) => (
          <div key={v.id} className="space-y-3">
            <div className="cartao">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link href={`/viaturas/${v.id}`} className="text-xl font-bold hover:underline">{v.matricula}</Link>
                  <div className="text-sm text-slate-600">{v.marca} {v.modelo}</div>
                </div>
                <div className="text-right text-sm">
                  <div className="font-semibold">{Km(v.km_atual)}</div>
                  <div className="text-xs text-slate-500">próx. revisão aos {Km(v.km_proxima_revisao)}</div>
                </div>
              </div>
              <div className="mt-2"><Alertas alertas={v.alertas} /></div>
            </div>
            <div className="cartao">
              <h2 className="mb-3 font-semibold">Registar km ou evento</h2>
              <FormEvento viaturaId={v.id} kmAtual={v.km_atual} />
            </div>
            <div className="cartao">
              <h2 className="mb-3 font-semibold">Passar a viatura</h2>
              <FormTroca viaturaId={v.id} colaboradores={outros} atualId={s.colaborador.id} kmAtual={v.km_atual} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const comAlerta = lista.filter((v) => v.alertas.length);
  const mostradas = soAlertas ? comAlerta : lista;
  const link = (e: string, a = soAlertas) => `/viaturas?estado=${e}${a ? "&alertas=1" : ""}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Viaturas</h1>
        <Link href="/viaturas/nova" className="btn">+ Nova viatura</Link>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {[...Object.keys(ESTADOS_VIATURA), "todas"].map((e) => (
          <Link key={e} href={link(e)} className={`rounded-full px-3 py-1 ${estado === e ? "bg-marca text-white" : "bg-white border border-slate-300"}`}>
            {ESTADOS_VIATURA[e] ?? "Todas"}
          </Link>
        ))}
        <span className="mx-2 text-slate-300">|</span>
        <Link href={link(estado, !soAlertas)} className={`rounded-full px-3 py-1 ${soAlertas ? "bg-amber-500 text-white" : "bg-amber-50 border border-amber-300 text-amber-800"}`}>
          Com alertas ({comAlerta.length})
        </Link>
      </div>

      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead>
            <tr><th>Matrícula</th><th>Viatura</th><th>Com quem</th><th>Km</th><th>Próx. revisão</th><th>IPO</th><th>IUC</th><th>Alertas</th></tr>
          </thead>
          <tbody>
            {mostradas.map((v) => (
              <tr key={v.id} className="hover:bg-slate-50">
                <td><Link href={`/viaturas/${v.id}`} className="font-mono font-semibold text-marca hover:underline">{v.matricula}</Link></td>
                <td className="text-xs">{v.marca} {v.modelo}</td>
                <td>
                  {v.colaborador ? (
                    <Link href={`/colaboradores/${v.colaborador.id}`} className="hover:underline">{v.colaborador.nome}</Link>
                  ) : <span className="text-slate-500">{v.localizacao ?? "—"}</span>}
                  <div className="text-xs text-slate-400">desde {dataPt(v.atribuida_em)}</div>
                </td>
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
