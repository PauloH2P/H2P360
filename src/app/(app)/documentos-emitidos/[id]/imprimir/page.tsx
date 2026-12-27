import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { linhasDoc, obterDoc, obterGuia } from "@/lib/dados/docs";
import { dataHoraLocal, numeroDoc } from "@/lib/documentos";
import { euro, pct, qtd } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { BotaoImprimir } from "@/components/BotaoImprimir";

/** Versão para imprimir ou guardar em PDF (Imprimir → Guardar como PDF no browser). */
export default async function ImprimirDocumento({ params }: PageProps<"/documentos-emitidos/[id]/imprimir">) {
  const { id } = await params;
  const s = await getSessao();
  const d = await obterDoc(s, id);
  if (!d) notFound();
  const [linhas, guia] = await Promise.all([linhasDoc(id), d.natureza === "transporte" ? obterGuia(id) : null]);
  const n = numeroDoc(d.tipo_codigo, d.serie, d.numero);
  const porIva = [...linhas.reduce((m, l) => m.set(l.iva_pct, (m.get(l.iva_pct) ?? 0) + l.total_liquido), new Map<number, number>())];
  return (
    <div className="mx-auto max-w-4xl space-y-6 bg-white p-6 text-sm text-ink print:p-0">
      <div className="flex gap-2 print:hidden">
        <Link href={`/documentos-emitidos/${d.id}`} className="btn-sec">← Voltar ao documento</Link>
        <BotaoImprimir />
      </div>
      <header className="flex items-start justify-between gap-6 border-b border-line pb-4">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-h2p.svg" alt="H2P" width={88} height={60} className="h-14 w-auto" />
          <p className="mt-2 font-semibold">H2Plus Energy, Lda.</p>
        </div>
        <div className="text-right">
          <h1 className="text-xl font-bold">{d.tipo_nome}</h1>
          <p className="font-mono text-lg">{n}</p>
          <p>Data: {dataPt(d.data)}</p>
          {guia?.at_codigo && <p>Código da AT: <strong className="font-mono">{guia.at_codigo}</strong></p>}
          {d.estado !== "fechado" && <p className="font-semibold uppercase text-negative">{d.estado === "anulado" ? "Anulado" : "Rascunho (aberto)"}</p>}
        </div>
      </header>
      {guia && !guia.at_codigo && (
        <p className="border border-negative p-2 font-semibold text-negative">Sem código da AT. Não serve para acompanhar o material em transporte.</p>
      )}
      {guia && (
        <section className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          {["Remetente", "Destinatário"].map((t) => (
            <div key={t}>
              <h2 className="text-xs uppercase text-muted">{t}</h2>
              <p className="font-semibold">{guia.empresa?.nome}</p>
              <p>NIF {guia.empresa?.nif ?? "por preencher"}</p>
              <p>{guia.empresa?.morada ?? "Morada por preencher"}</p>
              <p>{[guia.empresa?.codigo_postal, guia.empresa?.localidade].filter(Boolean).join(" ")}</p>
            </div>
          ))}
          <div>
            <h2 className="text-xs uppercase text-muted">Local de carga</h2>
            <p>{guia.carga?.descricao ?? "—"}</p>
            {guia.carga?.morada && <p>{guia.carga.morada}</p>}
            <p>{[guia.carga?.codigo_postal, guia.carga?.localidade].filter(Boolean).join(" ")}</p>
          </div>
          <div>
            <h2 className="text-xs uppercase text-muted">Transporte</h2>
            <p>Início: {dataHoraLocal(guia.inicio_transporte) ?? "—"}</p>
            <p>Matrícula: {guia.matricula ?? "—"}</p>
          </div>
        </section>
      )}
      <section className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        {!guia && <div>
          <h2 className="text-xs uppercase text-muted">{d.tipo_entidade === "clientes" ? "Cliente" : d.tipo_entidade === "fornecedores" ? "Fornecedor" : "Interno"}</h2>
          {d.entidade ? (
            <>
              <p className="font-semibold">{d.entidade}</p>
              {d.entidade_nif && <p>NIF {d.entidade_nif}</p>}
              {d.entidade_morada && <p>{d.entidade_morada}</p>}
              {d.entidade_email && <p>{d.entidade_email}</p>}
            </>
          ) : <p>—</p>}
        </div>}
        <div>
          <h2 className="text-xs uppercase text-muted">Obra</h2>
          <p className="font-semibold">{d.obra_codigo} · {d.obra_nome}</p>
          {d.morada ? (
            <>
              <h2 className="mt-2 text-xs uppercase text-muted">Morada de descarga</h2>
              <p>{d.morada.descricao}</p>
              {d.morada.morada && <p>{d.morada.morada}</p>}
              <p>{[d.morada.codigo_postal, d.morada.localidade].filter(Boolean).join(" ")}</p>
              {(d.morada.contacto || d.morada.telemovel) && <p>Contacto: {[d.morada.contacto, d.morada.telemovel].filter(Boolean).join(" · ")}</p>}
            </>
          ) : d.obra_morada && <p>{d.obra_morada}</p>}
          {d.responsavel && <p className="mt-2">Responsável da obra: {d.responsavel}</p>}
        </div>
      </section>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b-2 border-ink text-left">
            <th className="py-1 pr-2">Ref.</th><th className="py-1 pr-2">Designação</th><th className="py-1 pr-2 text-right">Qtd.</th><th className="py-1 pr-2">Un.</th>
            {!guia && <><th className="py-1 pr-2 text-right">Preço</th><th className="py-1 pr-2 text-right">Desc.</th><th className="py-1 pr-2 text-right">IVA</th><th className="py-1 text-right">Total</th></>}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.id} className="border-b border-line align-top">
              <td className="py-1 pr-2 font-mono">{l.referencia ?? ""}</td>
              <td className="py-1 pr-2">{l.designacao}</td>
              <td className="py-1 pr-2 text-right tabular-nums">{qtd(l.quantidade)}</td>
              <td className="py-1 pr-2">{l.unidade}</td>
              {!guia && <>
              <td className="py-1 pr-2 text-right tabular-nums">{euro(l.preco_unitario, 4).replace(/(,\d\d)00(\s€)/, "$1$2")}</td>
              <td className="py-1 pr-2 text-right tabular-nums">{l.desconto_pct ? pct(l.desconto_pct) : ""}</td>
              <td className="py-1 pr-2 text-right tabular-nums">{pct(l.iva_pct)}</td>
              <td className="py-1 text-right tabular-nums">{euro(l.total_liquido)}</td>
              </>}
            </tr>
          ))}
        </tbody>
      </table>
      {!guia && <div className="ml-auto w-72 space-y-1">
        <div className="flex justify-between"><span>Total líquido</span><span className="tabular-nums">{euro(d.total_liquido)}</span></div>
        {porIva.map(([taxa, base]) => (
          <div key={taxa} className="flex justify-between text-muted"><span>IVA {pct(taxa)} sobre {euro(base)}</span><span className="tabular-nums">{euro(Math.round(base * taxa) / 100)}</span></div>
        ))}
        <div className="flex justify-between border-t border-ink pt-1 font-bold"><span>Total</span><span className="tabular-nums">{euro(d.total_liquido + d.total_iva)}</span></div>
      </div>}
      {d.observacoes && <section><h2 className="text-xs uppercase text-muted">Observações</h2><p className="whitespace-pre-line">{d.observacoes}</p></section>}
    </div>
  );
}
