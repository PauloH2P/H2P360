import type { ReactNode } from "react";
import type { Doc, Guia, LinhaDoc } from "@/lib/dados/docs";
import type { DadosImpressao } from "@/lib/dados/impressao";
import { dataHoraLocal, numeroDoc, totaisDoc } from "@/lib/documentos";
import { euro, pct, qtd } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { marcaDe, modeloDe, valor } from "@/lib/impressao";

type Morada = { descricao?: string | null; morada: string | null; codigo_postal: string | null; localidade: string | null };
const Local = ({ m }: { m: Morada }) => (
  <>
    {m.descricao && <p>{m.descricao}</p>}
    {m.morada && <p>{m.morada}</p>}
    {(m.codigo_postal || m.localidade) && <p>{[m.codigo_postal, m.localidade].filter(Boolean).join(" ")}</p>}
  </>
);
const Bloco = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="break-inside-avoid">
    <h2 className="border-b border-ink pb-0.5 text-sm font-bold">{titulo}</h2>
    <div className="px-2 pt-1">{children}</div>
  </section>
);

/** Folha A4 comum a todos os documentos. O que muda por tipo está em src/lib/impressao.ts. */
export function FolhaDocumento({ d, linhas, guia, x }: { d: Doc; linhas: LinhaDoc[]; guia: Guia | null; x: DadosImpressao }) {
  const modelo = modeloDe(d.natureza);
  const n = numeroDoc(d.tipo_codigo, d.serie, d.numero);
  const marca = marcaDe(d.natureza, d.estado);
  const comValores = modelo.valores !== "sem";
  const cheios = modelo.valores === "completos";
  const t = totaisDoc(linhas);
  const obra = `${d.obra_codigo} - ${d.obra_nome}`;
  const cabecalhos: [string, string][] = guia
    ? [["Matrícula", guia.matricula ?? "—"], ["Início do transporte", dataHoraLocal(guia.inicio_transporte) ?? "—"], ["Obra", obra], ["Data de emissão", dataPt(d.data)]]
    : [["Requisição", x.requisicoes.join(", ") || "—"], ["Colaborador", d.autor ?? "—"], ["Obra", obra], ["Data de emissão", dataPt(d.data)]];

  return (
    <article className="folha">
      <header className="grid gap-6 sm:grid-cols-2 print:grid-cols-2">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-h2p.svg" alt="H2P Instalações Elétricas" width={167} height={114} className="mb-2 h-28 w-auto" />
          {guia && <p className="text-muted">Remetente</p>}
          <p className="text-sm font-bold uppercase">{x.empresa.nome}</p>
          <Local m={x.empresa} />
          <p className="font-bold">E-mail: {x.email}</p>
          <p className="font-bold">NIF: {x.empresa.nif}</p>
          <p>CS: {x.capital}</p>
          <p>{x.alvara}</p>
          <p>{x.certificacoes}</p>
        </div>
        <div className="flex flex-col">
          <div className="text-right">
            <h1 className="text-lg font-bold leading-snug">{d.tipo_nome}</h1>
            <p className="text-base font-bold">Nº {n}</p>
            {marca && <p className={marca.aviso ? "text-sm font-bold text-negative" : "text-xs"}>{marca.texto}</p>}
            {guia?.at_codigo && <p className="text-sm">Código da AT: <strong>{guia.at_codigo}</strong></p>}
          </div>
          <div className="mt-auto pt-4">
            <p className="pb-1 text-right">
              {guia ? "Destinatário" : d.tipo_entidade === "clientes" ? "Cliente"
                : d.tipo_entidade === "fornecedores" ? `Fornecedor${x.entidade?.codigo ? ` nº ${x.entidade.codigo}` : ""}` : "Obra"}
            </p>
            <div className="min-h-28 bg-[#ebebeb] p-2 text-xs">
              {guia ? (
                <><p className="font-bold uppercase">{x.empresa.nome}</p><Local m={x.empresa} /><p className="mt-1">NIF: {x.empresa.nif}</p></>
              ) : x.entidade ? (
                <>
                  <p className="font-bold uppercase">{x.entidade.nome}</p><Local m={x.entidade} />
                  {x.entidade.nif && <p className="mt-1">V/ Nº Contribuinte: {x.entidade.nif}</p>}
                </>
              ) : (
                <><p className="font-bold">{obra}</p>{d.obra_morada && <p>{d.obra_morada}</p>}</>
              )}
            </div>
          </div>
        </div>
      </header>

      {guia && !guia.at_codigo && (
        <p className="mt-4 border border-negative p-2 text-xs font-bold text-negative">Sem código da AT. Não serve para acompanhar o material em transporte.</p>
      )}

      <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-[1fr_1.3fr_2fr_0.8fr] print:grid-cols-[1fr_1.3fr_2fr_0.8fr]">
        {cabecalhos.map(([k, v]) => (
          <div key={k}><dt className="border-b border-brand-ink pb-0.5 font-bold">{k}</dt><dd className="pt-1">{v}</dd></div>
        ))}
      </dl>

      <div className="mt-3 overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-brand-ink text-left text-white">
              <th className="p-1.5">Referência</th><th className="p-1.5">Designação</th><th className="p-1.5 text-right">Quant.</th><th className="p-1.5">Un.</th>
              {comValores && <><th className="p-1.5 text-right">Pr. Unitário</th><th className="p-1.5 text-right">Desc. %</th><th className="p-1.5 text-right">IVA %</th><th className="p-1.5 text-right">Total Líquido</th></>}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className="break-inside-avoid border-b border-dotted border-line-strong align-top">
                <td className="whitespace-nowrap p-1.5">{l.referencia ?? ""}</td>
                <td className="p-1.5">{l.designacao}</td>
                <td className="p-1.5 text-right">{qtd(l.quantidade)}</td>
                <td className="p-1.5">{l.unidade}</td>
                {comValores && (
                  <>
                    <td className="whitespace-nowrap p-1.5 text-right">{cheios && valor(l.preco_unitario, 4)}</td>
                    <td className="p-1.5 text-right">{cheios && qtd(l.desconto_pct)}</td>
                    <td className="p-1.5 text-right">{cheios && qtd(l.iva_pct)}</td>
                    <td className="whitespace-nowrap p-1.5 text-right">{cheios && valor(l.total_liquido)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <footer className="mt-auto break-inside-avoid pt-8">
        <div className={`grid gap-6 ${cheios ? "sm:grid-cols-[3fr_2fr] print:grid-cols-[3fr_2fr]" : ""}`}>
          <div className="space-y-4">
            <Bloco titulo="Responsável">
              <p>{d.responsavel ?? "—"}</p>
              {x.responsavel_telefone && <p>{x.responsavel_telefone}</p>}
            </Bloco>
            <div className={`grid gap-4 ${guia ? "grid-cols-3" : "grid-cols-2"}`}>
              {guia && <Bloco titulo="Carga">{guia.carga ? <Local m={guia.carga} /> : <p>—</p>}</Bloco>}
              <Bloco titulo="Descarga">
                {d.morada ? (
                  <>
                    <Local m={d.morada} />
                    {(d.morada.contacto || d.morada.telemovel) && <p>Contacto: {[d.morada.contacto, d.morada.telemovel].filter(Boolean).join(" · ")}</p>}
                  </>
                ) : <p>{d.obra_morada ?? "—"}</p>}
              </Bloco>
              <Bloco titulo="Observações"><p className="whitespace-pre-line">{d.observacoes}</p></Bloco>
            </div>
          </div>
          {cheios && (
            <Bloco titulo="TOTAIS">
              <dl className="space-y-2 text-xs">
                {([["Total Ilíquido", t.bruto], ["Total Descontos", t.descontos], ["Total Base Incid. IVA", t.base]] as const).map(([k, v]) => (
                  <div key={k} className="flex justify-between"><dt className="font-bold">{k}</dt><dd>{euro(v)}</dd></div>
                ))}
                {t.porTaxa.length > 1 && t.porTaxa.map((i) => (
                  <div key={i.taxa} className="flex justify-between text-muted"><dt>IVA {pct(i.taxa)} sobre {euro(i.base)}</dt><dd>{euro(i.iva)}</dd></div>
                ))}
                <div className="flex justify-between"><dt className="font-bold">Total de IVA</dt><dd>{euro(t.iva)}</dd></div>
                <div className="flex justify-between border-b border-brand-ink pb-1 text-sm font-bold"><dt>TOTAL DOCUMENTO</dt><dd>{euro(t.total)}</dd></div>
              </dl>
            </Bloco>
          )}
        </div>
        {modelo.nota && <p className="mt-4 text-[10px] text-[#d00000]">{modelo.nota(n, x.emailFaturas)}</p>}
      </footer>
    </article>
  );
}
