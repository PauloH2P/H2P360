import { exigir } from "@/lib/auth";
import { listarUnidades } from "@/lib/dados/tabelas";
import { BotaoAcao, FormUnidade } from "@/components/FormsCompras";

/** BACKOFFICE > Unidades de medida: as unidades que se podem escolher nos artigos e nas linhas dos documentos. */
export default async function UnidadesPage() {
  await exigir("unidades_medida", "gerir");
  const unidades = await listarUnidades();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Unidades de medida</h1>
      <p className="text-sm text-muted">Só se pode apagar uma unidade que nenhum artigo nem nenhuma linha de encomenda use.</p>
      <div className="cartao space-y-2">
        {unidades.map((u) => (
          <div key={u.codigo} className="flex flex-wrap items-end gap-2">
            <div className="flex-1"><FormUnidade u={u} /></div>
            <span className="pb-2 text-xs text-muted">{u.n_artigos} artigos</span>
            {u.n_artigos === 0 && <BotaoAcao acao="apagarUnidade" campos={{ codigo: u.codigo }} texto="Apagar" sec confirmar={`Apagar ${u.codigo}?`} />}
          </div>
        ))}
      </div>
      <div className="cartao space-y-2">
        <h2 className="font-semibold">Nova unidade</h2>
        <FormUnidade />
      </div>
    </div>
  );
}
