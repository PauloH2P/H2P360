import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { linhasDoc, obterDoc, obterGuia } from "@/lib/dados/docs";
import { dadosImpressao } from "@/lib/dados/impressao";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { FolhaDocumento } from "@/components/FolhaDocumento";

/** Versão para imprimir ou guardar em PDF (Imprimir → Guardar como PDF no browser). */
export default async function ImprimirDocumento({ params }: PageProps<"/documentos-emitidos/[id]/imprimir">) {
  const { id } = await params;
  const s = await getSessao();
  const d = await obterDoc(s, id);
  if (!d) notFound();
  const [linhas, guia, x] = await Promise.all([linhasDoc(id), d.natureza === "transporte" ? obterGuia(id) : null, dadosImpressao(id)]);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        <Link href={`/documentos-emitidos/${d.id}`} className="btn-sec">← Voltar ao documento</Link>
        <BotaoImprimir />
      </div>
      <FolhaDocumento d={d} linhas={linhas} guia={guia} x={x} />
    </>
  );
}
