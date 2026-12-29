import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeAlgumDoc, podeTodos } from "@/lib/permissoes";
import { fornecedoresParaMapa, linhasMapa, obterMapa, propostasMapa } from "@/lib/dados/mapas";
import { TIPOS_MAPA, diferenca } from "@/lib/fluxo";
import { eMapaMO } from "@/lib/excel-mapa";
import { euro } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Campo, Escolha, Pilula, hojePt } from "@/components/Campos";
import { leituraConfigurada } from "@/lib/leitura-ia";
import { sharepointConfigurado } from "@/lib/dados/sharepoint";
import { ExcelSharepoint } from "@/components/ExcelSharepoint";
import { FormAcao } from "@/components/FormAcao";
import { PedirPropostas } from "@/components/PedirPropostas";
import { PropostaMapa } from "@/components/PropostaMapa";
import { adjudicarMapa, anularAdjudicacao, apagarMapa, atualizarExcelMapa, encomendarMapa, guardarMapa, retirarProposta } from "../../fluxo-acoes";

const num = (v: number, c = 2) => v.toLocaleString("pt-PT", { minimumFractionDigits: c, maximumFractionDigits: 4 });

export default async function MapaPage({ params, searchParams }: PageProps<"/mapas/[id]">) {
  const { id } = await params;
  const s = await exigir("mapas", "ver");
  const m = await obterMapa(id);
  if (!m) notFound();
  const aberto = !m.proposta_id;
  const editar = podeTodos(s, "mapas", "editar");
  const aprovar = podeTodos(s, "mapas", "aprovar");
  const [linhas, propostas, fornecedores, sp, leituraAtiva, sharepoint] = await Promise.all([linhasMapa(id), propostasMapa(id), editar && aberto ? fornecedoresParaMapa(id, m.familia) : [], searchParams, leituraConfigurada(), sharepointConfigurado()]);
  const aPreencher = editar && aberto ? propostas.find((p) => p.id === sp.precos) : undefined;
  const comPreco = propostas.filter((p) => p.total);
  // Só as propostas completas concorrem ao total mais baixo.
  const completas = comPreco.filter((p) => p.valor !== null || p.n_precos === linhas.length);
  const melhor = completas.length ? Math.min(...completas.map((p) => p.total!)) : null;
  const sugerida = [...(completas.length ? completas : comPreco)].sort((a, b) => a.total! - b.total!)[0];

  return (
    <div className="space-y-4">
      <Cabecalho titulo={<>{m.familia} · {m.familia_nome}</>} voltar={<Link href={`/mapas?obra=${m.obra_id}`} className="text-sm text-brand-ink hover:underline">← Mapas da obra {m.obra}</Link>}>
        {m.proposta_id ? <Pilula cor="ok">Adjudicado a {m.fornecedor}</Pilula> : <Pilula cor="aviso">Por adjudicar</Pilula>}
      </Cabecalho>
      <p className="text-sm text-muted">Obra {m.obra} · {m.obra_nome} · {TIPOS_MAPA[m.tipo]} · {m.n_linhas} artigos</p>
      {(sharepoint || m.excel_link) && <ExcelSharepoint id={id} registo={m} acao={editar && sharepoint ? atualizarExcelMapa : undefined} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([["Venda", m.venda], ["Seco", m.seco], [`Objetivo (−${num(m.objetivo_pct, 0)} %)`, m.objetivo], ["Compra", m.compra]] as const).map(([t, v]) => (
          <div key={t} className="cartao">
            <div className="text-xs text-muted">{t}</div><div className="text-xl font-bold tabular-nums">{euro(v)}</div>
            {t === "Compra" && m.compra !== null && <div className="text-xs text-muted">{euro(diferenca(m.objetivo, m.compra))} face ao objetivo</div>}
          </div>
        ))}
      </div>

      {editar && aberto && <PedirPropostas mapaId={id} tipo={eMapaMO(m) ? "mao_obra" : "material"} fornecedores={[...fornecedores]} hoje={hojePt()} aberto={!propostas.length} />}

      {editar && aberto && propostas.length > 0 && (
        <PropostaMapa key={aPreencher?.id ?? ""} mapaId={id} linhas={[...linhas]} propostas={[...propostas]} inicial={aPreencher?.id} hoje={hojePt()} leituraAtiva={leituraAtiva} arquivar={sharepoint} />
      )}

      <section className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead>
            <tr>
              <th>Artigo</th><th className="min-w-64">Descrição</th><th className="text-right">Qt.</th><th className="text-right">Venda</th><th className="text-right">Seco</th>
              {propostas.map((p) => (
                <th key={p.id} className="min-w-36 text-right align-bottom">
                  <div>{p.fornecedor}</div>
                  <div className="font-normal normal-case text-white/70">{p.data_rececao ? `recebida ${dataPt(p.data_rececao)}` : `pedida ${dataPt(p.data_pedido)}`}</div>
                  {editar && aberto && <Link href={`/mapas/${id}?precos=${p.id}#precos`} className="font-normal normal-case text-white underline">{p.data_rececao ? "Alterar preços" : "Preencher preços"}</Link>}
                  {editar && aberto && <a href={`/mapas/${id}/pedido/${p.id}`} download className="ml-2 font-normal normal-case text-white underline">Email</a>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const precos = propostas.map((p) => p.precos[l.id]).filter((x) => x !== undefined);
              const min = precos.length > 1 ? Math.min(...precos) : null;
              return (
                <tr key={l.id}>
                  <td className="font-mono text-xs">{l.artigo ?? "—"}</td><td className="text-xs">{l.descricao}</td>
                  <td className="whitespace-nowrap text-right text-xs tabular-nums">{num(l.quantidade, 0)} {l.unidade}</td>
                  <td className="text-right text-xs tabular-nums">{num(l.venda_unit)}</td><td className="text-right text-xs tabular-nums">{num(l.seco_unit)}</td>
                  {propostas.map((p) => {
                    const v = p.precos[l.id];
                    return <td key={p.id} className={`text-right text-xs tabular-nums ${v !== undefined && v === min ? "bg-positive-tint font-semibold text-positive" : ""}`}>{v === undefined ? "—" : num(v)}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={3}>Total</td><td className="text-right tabular-nums">{euro(m.venda)}</td><td className="text-right tabular-nums">{euro(m.seco)}</td>
              {propostas.map((p) => (
                <td key={p.id} className={`text-right tabular-nums ${p.total && p.total === melhor && completas.includes(p) ? "bg-positive-tint text-positive" : ""}`}>
                  {euro(p.total)}
                  {p.data_rececao && p.valor === null && p.n_precos < linhas.length && <div className="text-xs font-normal text-warning">faltam {linhas.length - p.n_precos} preços</div>}
                  {p.id === m.proposta_id && <div className="text-xs">adjudicado</div>}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </section>

      {aprovar && aberto && comPreco.length > 0 && (
        <section className="cartao space-y-3">
          <h2 className="font-semibold">Adjudicar</h2>
          <FormAcao acao={adjudicarMapa} botao="Adjudicar">
            <input type="hidden" name="mapa_id" value={id} />
            <Escolha nome="proposta_id" rotulo="Fornecedor *" valor={sugerida?.id} opcoes={comPreco.map((p) => ({ v: p.id, r: `${p.fornecedor} · ${euro(p.total)}` }))} required />
            <Campo nome="data" rotulo="Data *" type="date" valor={hojePt()} required />
          </FormAcao>
        </section>
      )}
      {!aberto && (
        <section className="cartao flex flex-wrap items-start gap-4">
          {m.encomenda_id && <Link href={`/documentos-emitidos/${m.encomenda_id}`} className="btn-sec">Ver encomenda</Link>}
          {!m.encomenda_id && podeAlgumDoc(s, "criar") && <FormAcao acao={encomendarMapa} botao="Criar encomenda" className="grid gap-2"><input type="hidden" name="mapa_id" value={id} /></FormAcao>}
          {aprovar && <FormAcao acao={anularAdjudicacao} botao="Anular adjudicação" sec confirmar="O mapa volta a ficar por adjudicar." className="grid gap-2"><input type="hidden" name="mapa_id" value={id} /></FormAcao>}
        </section>
      )}

      {editar && (
        <details className="cartao">
          <summary className="cursor-pointer font-semibold">Objetivo, observações e gestão do mapa</summary>
          <div className="mt-3 space-y-4">
            <FormAcao acao={guardarMapa} botao="Guardar mapa">
              <input type="hidden" name="id" value={id} />
              <Campo nome="objetivo_pct" rotulo="Objetivo: % abaixo do seco" valor={m.objetivo_pct} inputMode="decimal" required />
              <Campo nome="observacoes" rotulo="Observações (aparecem em Compras)" valor={m.observacoes} maxLength={2000} largo />
            </FormAcao>
            {aberto && propostas.length > 0 && (
              <FormAcao acao={retirarProposta} botao="Retirar fornecedor" sec confirmar="A proposta e os preços deste fornecedor são apagados.">
                <input type="hidden" name="mapa_id" value={id} />
                <Escolha nome="proposta_id" id="retirar" rotulo="Fornecedor a retirar" opcoes={propostas.map((p) => ({ v: p.id, r: p.fornecedor }))} />
              </FormAcao>
            )}
            {aberto && podeTodos(s, "mapas", "anular") && <FormAcao acao={apagarMapa} botao="Apagar mapa" sec confirmar="O mapa e as suas linhas são apagados."><input type="hidden" name="id" value={id} /></FormAcao>}
          </div>
        </details>
      )}
    </div>
  );
}
