import Link from "next/link";
import { exigir } from "@/lib/auth";
import { listarSeries, listarTipos } from "@/lib/dados/docs";
import { FormTipoDocumentoEmitido } from "@/components/FormsDocs";

/** BACKOFFICE > Conf. Documentos: tipos de documento do módulo Documentos. */
export default async function ConfDocumentosPage() {
  await exigir("conf_documentos", "gerir");
  const [tipos, series] = await Promise.all([listarTipos(), listarSeries()]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Conf. Documentos</h1>
      <p className="text-sm text-muted">
        O papel no circuito decide os custos da obra: encomendas fechadas contam como comprometido, guias de receção como recebido
        (e atualizam o último preço de custo dos artigos) e faturas de fornecedor como faturado. As séries editam-se em <Link href="/series" className="text-brand-ink hover:underline">Séries</Link>.
      </p>
      {tipos.map((t) => (
        <div key={t.id} className="cartao space-y-1">
          <div className="text-xs text-muted">{t.n_documentos} documentos</div>
          <FormTipoDocumentoEmitido t={t} series={series} />
        </div>
      ))}
      <div className="cartao space-y-2">
        <h2 className="font-semibold">Novo tipo de documento</h2>
        <FormTipoDocumentoEmitido series={series} />
      </div>
    </div>
  );
}
