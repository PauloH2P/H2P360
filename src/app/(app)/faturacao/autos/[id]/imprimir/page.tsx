import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { linhasAuto, obraDoAuto, obterAuto } from "@/lib/dados/financeiro";
import { dadosEmpresa } from "@/lib/dados/impressao";
import { euro, qtd } from "@/lib/compras";
import { TIPOS_AUTO, comTitulos, totaisAuto } from "@/lib/financeiro";
import { valor } from "@/lib/impressao";
import { dataPt } from "@/lib/tipos";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { MESES } from "@/components/Financeiro";

const n6 = (n: number) => Number(n.toFixed(6));

/** Folha do auto para enviar ao cliente (Imprimir → Guardar como PDF no browser). */
export default async function ImprimirAuto({ params, searchParams }: PageProps<"/faturacao/autos/[id]/imprimir">) {
  await exigir("autos", "ver");
  const a = await obterAuto((await params).id);
  if (!a) notFound();
  const todos = (await searchParams).artigos !== "medidos";
  const [linhas, o, x] = await Promise.all([linhasAuto(a), obraDoAuto(a.obra_id), dadosEmpresa()]);
  if (!o) notFound();
  const t = totaisAuto(linhas);
  const visiveis = todos ? linhas : comTitulos([...linhas], (l) => l.anterior !== 0 || l.atual !== 0);
  const base = `/faturacao/autos/${a.id}`;
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        <Link href={base} className="btn-sec">← Voltar ao auto</Link>
        <Link href={`${base}/imprimir${todos ? "?artigos=medidos" : ""}`} className="btn-sec">{todos ? "Só os artigos medidos" : "Todos os artigos"}</Link>
        <BotaoImprimir />
      </div>
      <article className="folha folha-larga">
        <header className="flex items-start justify-between gap-6">
          <div className="flex gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-h2p.svg" alt="H2P Instalações Elétricas" width={167} height={114} className="h-20 w-auto" />
            <div><p className="text-sm font-bold uppercase">{x.empresa.nome}</p><p>{x.empresa.morada}</p><p>{[x.empresa.codigo_postal, x.empresa.localidade].filter(Boolean).join(" ")}</p><p>NIF: {x.empresa.nif}</p><p>{x.alvara}</p></div>
          </div>
          <div className="text-right">
            <h1 className="text-lg font-bold">Auto de medição n.º {a.numero}</h1>
            {a.tipo !== "contratual" && <p className="font-bold">{TIPOS_AUTO[a.tipo]}</p>}
            <p className="text-sm first-letter:uppercase">{MESES[Number(a.mes.slice(5)) - 1]} de {a.mes.slice(0, 4)}</p>
            {a.data_envio && <p>Data: {dataPt(a.data_envio)}</p>}
          </div>
        </header>
        <dl className="mt-4 grid grid-cols-3 gap-x-5">
          {([["Obra", `${o.codigo} - ${o.nome}`], ["Cliente", [o.cliente, o.cliente_nif && `NIF ${o.cliente_nif}`].filter(Boolean).join(" · ") || "—"], ["Diretor de obra", o.diretor ?? "—"]] as const).map(([k, v]) => (
            <div key={k}><dt className="border-b border-brand-ink pb-0.5 font-bold">{k}</dt><dd className="pt-1">{v}</dd></div>
          ))}
        </dl>
        <div className="mt-4 overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse text-[9px]">
            <thead>
              <tr className="bg-brand-ink text-white">
                <th colSpan={6} className="p-1 text-left">Contrato</th><th colSpan={2} className="border-l border-white p-1">Autos anteriores</th><th colSpan={2} className="border-l border-white p-1">Este auto</th>
                <th colSpan={2} className="border-l border-white p-1">Acumulado</th><th colSpan={2} className="border-l border-white p-1">Saldo</th>
              </tr>
              <tr className="bg-[#ebebeb] text-right">
                <th className="p-1 text-left">Pos.</th><th className="p-1 text-left">Designação</th><th className="p-1 text-left">Un.</th><th className="p-1">Quant.</th><th className="p-1">Preço unit.</th><th className="p-1">Valor</th>
                {["ant", "este", "acum", "saldo"].map((k) => [<th key={`${k}q`} className="p-1">Quant.</th>, <th key={`${k}v`} className="p-1">Valor</th>])}
              </tr>
            </thead>
            <tbody>
              {visiveis.map((l) => {
                if (l.quantidade === null) return <tr key={l.id} className="break-inside-avoid break-after-avoid border-b border-line-strong font-bold"><td className="whitespace-nowrap p-1">{l.artigo}</td><td colSpan={13} className="p-1">{l.descricao}</td></tr>;
                const p = l.preco_unit ?? 0, acumulado = n6(l.anterior + l.atual);
                return (
                  <tr key={l.id} className="break-inside-avoid border-b border-dotted border-line-strong text-right align-top">
                    <td className="whitespace-nowrap p-1 text-left">{l.artigo}</td><td className="whitespace-pre-line p-1 text-left">{l.descricao}</td><td className="p-1 text-left">{l.unidade}</td>
                    <td className="p-1">{qtd(l.quantidade)}</td><td className="whitespace-nowrap p-1">{valor(p, 2)}</td><td className="whitespace-nowrap p-1">{valor(l.quantidade * p)}</td>
                    {[l.anterior, l.atual, acumulado, n6(l.quantidade - acumulado)].map((q, i) => [
                      <td key={`${i}q`} className={`p-1 ${i === 1 ? "font-bold" : ""}`}>{q ? qtd(q) : ""}</td>, <td key={`${i}v`} className={`whitespace-nowrap p-1 ${i === 1 ? "font-bold" : ""}`}>{q ? valor(q * p) : ""}</td>])}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <footer className="mt-auto grid break-inside-avoid grid-cols-[1fr_1fr_1.2fr] gap-8 pt-8">
          {["Pela H2P", "Pelo cliente"].map((q) => <div key={q} className="flex flex-col justify-end"><p className="border-t border-ink pt-1">{q}</p><p className="text-muted">Data: ____ / ____ / ________</p></div>)}
          <dl className="space-y-1 text-xs">
            {([["Valor do contrato", t.contrato], ["Autos anteriores", t.anterior], ["Acumulado", t.acumulado], ["Saldo por faturar", t.saldo]] as const).map(([k, v]) => <div key={k} className="flex justify-between"><dt>{k}</dt><dd>{euro(v)}</dd></div>)}
            <div className="flex justify-between border-y border-brand-ink py-1 text-sm font-bold"><dt>VALOR DESTE AUTO</dt><dd>{euro(t.atual)}</dd></div>
            <p className="text-[10px]">Valores sem IVA.</p>
          </dl>
        </footer>
      </article>
    </>
  );
}
