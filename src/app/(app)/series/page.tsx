import { exigir } from "@/lib/auth";
import { listarSeries } from "@/lib/dados/docs";
import { FormSerie } from "@/components/FormsDocs";

/** BACKOFFICE > Séries: a numeração dos documentos recomeça em cada série (ex.: uma por ano). */
export default async function SeriesPage() {
  await exigir("encomendas", "gerir");
  const series = await listarSeries();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Séries</h1>
      <p className="text-sm text-muted">Cada tipo de documento numera de novo em cada série. Uma série nova fica disponível em todos os tipos ativos.</p>
      <div className="cartao space-y-3">
        {series.map((s) => (
          <div key={s.id} className="flex flex-wrap items-end gap-2">
            <div className="flex-1"><FormSerie s={s} /></div>
            <span className="pb-2 text-xs text-muted">{s.n_documentos} documentos</span>
          </div>
        ))}
      </div>
      <div className="cartao space-y-2">
        <h2 className="font-semibold">Nova série</h2>
        <FormSerie />
      </div>
    </div>
  );
}
