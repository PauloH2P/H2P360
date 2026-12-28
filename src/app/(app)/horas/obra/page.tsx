import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { listarRegistos, trabalhadoresParaFolha } from "@/lib/dados/horas";
import { obrasParaEscolher, obterObra } from "@/lib/dados/obras";
import { eUuid } from "@/lib/dados/colaboradores";
import { horasPorTipo } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { FormFolhaObra } from "@/components/FormsObras";
import { AbasHoras } from "@/components/AbasHoras";

/** Folha diária: o encarregado ou o diretor de obra lança num só passo as horas da equipa da obra num dia. */
export default async function FolhaObraPage({ searchParams }: PageProps<"/horas/obra">) {
  const s = await exigir("horas", "criar", "proprio");
  const sp = await searchParams;
  const hoje = new Date().toISOString().slice(0, 10);
  const data = typeof sp.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.data) && sp.data <= hoje ? sp.data : hoje;
  const obras = await obrasParaEscolher(s);
  const obraId = eUuid(sp.obra) && obras.some((o) => o.id === sp.obra) ? sp.obra : obras[0]?.id;
  const obra = obraId ? await obterObra(obraId) : null;
  const eu = s.colaborador.id;
  const chefe = Boolean(obra && (podeTodos(s, "horas", "criar") || obra.diretor_obra_id === eu || obra.encarregado_id === eu));
  const [equipa, registos] = obra
    ? await Promise.all([trabalhadoresParaFolha(obra.id), listarRegistos(s, { mes: data.slice(0, 7), obraId: obra.id })])
    : [[], []];
  const pessoas = chefe ? equipa : equipa.filter((p) => p.id === eu);
  const jaLancados = Object.fromEntries(registos.filter((r) => r.data === data).map((r) => [r.colaborador_id, { horas: horasPorTipo([r]), estadia: r.estadia, editar: pode(s, "horas", "editar", r.criado_por) }]));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Registo de horas</h1>
      <AbasHoras atual="obra" />
      {obras.length === 0 ? <div className="cartao text-sm text-muted">Não há obras abertas em que possa lançar horas.</div> : (
        <>
          <form action="/horas/obra" className="flex flex-wrap items-end gap-2">
            <div>
              <label className="rotulo" htmlFor="fo-obra">Obra</label>
              <select id="fo-obra" name="obra" defaultValue={obraId} className="campo">
                {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="rotulo" htmlFor="fo-data">Dia</label>
              <input id="fo-data" name="data" type="date" defaultValue={data} max={hoje} className="campo" />
            </div>
            <button className="btn-sec">Abrir</button>
          </form>
          <div className="cartao space-y-3">
            <h2 className="font-semibold">{obra?.codigo} · {obra?.nome} · {dataPt(data)}</h2>
            {pessoas.length === 0
              ? <p className="text-sm text-muted">Ninguém atribuído a esta obra. Atribua os trabalhadores na ficha da obra.</p>
              : <FormFolhaObra key={`${obraId}-${data}`} obraId={obraId!} data={data} pessoas={pessoas} jaLancados={jaLancados} />}
          </div>
        </>
      )}
    </div>
  );
}
