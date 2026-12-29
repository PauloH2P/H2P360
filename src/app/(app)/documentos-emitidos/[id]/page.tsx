import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { listaObras, listarArtigos } from "@/lib/dados/compras";
import { precosDoFornecedor } from "@/lib/dados/precos";
import { sql } from "@/lib/db";
import { obrasParaEscolher } from "@/lib/dados/obras";
import { codigosUnidades } from "@/lib/dados/tabelas";
import {
  associados, linhasDoc, linhasPendentes, listaClientes, listaFornecedoresAtivos, listaMoradasAtivas, listaResponsaveis, listarSeries, listarTipos,
  obterDoc, obterGuia, podeDoc,
} from "@/lib/dados/docs";
import { listaMatriculas } from "@/lib/dados/viaturas";
import { ambito, podeTipoDoc } from "@/lib/permissoes";
import { NATUREZAS, SEGUINTE, TIPOS_ENTIDADE, dataHoraLocal, linhaMorada, numeroDoc, totaisDoc } from "@/lib/documentos";
import { euro, pct, qtd } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { EstadoDoc } from "@/components/Compras";
import { Totais } from "@/components/NovoDocumento";
import { BotaoDoc, EditarLinha, FormCodigoAt, FormDocumento, FormImportarLinhas, FormImportarXls, FormLinhaDoc, FormTransformar } from "@/components/FormsDocs";

export default async function DocumentoPage({ params }: PageProps<"/documentos-emitidos/[id]">) {
  const { id } = await params;
  const s = await getSessao();
  const d = await obterDoc(s, id);
  if (!d) notFound();
  const editar = d.estado === "aberto" && podeDoc(s, d, "editar");
  const transporte = d.natureza === "transporte";
  const [linhas, ligados, guia] = await Promise.all([linhasDoc(id), associados(s, id), transporte ? obterGuia(id) : null]);
  const matriculas = editar && transporte && ambito(s, "frota", "ver") === "todos" ? await listaMatriculas() : [];
  const temDestinos = linhas.some((l) => l.destinos.length);
  const [pendentes, artigos, unidades, tipos, series, obras, fornecedores, clientes, moradas, responsaveis] = editar
    ? await Promise.all([linhasPendentes(s, id), listarArtigos({}), codigosUnidades(), listarTipos(), listarSeries(),
        d.natureza === "requisicao" ? obrasParaEscolher(s) : listaObras(), listaFornecedoresAtivos(), listaClientes(), listaMoradasAtivas(), listaResponsaveis()])
    : [[], [], [], [], [], [], [], [], [], []];
  const precos = new Map((editar ? (await precosDoFornecedor(sql, d.fornecedor_id)).lista : []).map((p) => [p.artigo_id, { preco: p.preco, desconto_pct: p.desconto_pct, referencia: p.referencia_fornecedor }]));
  const seguinte = SEGUINTE[d.natureza];
  const transformar = seguinte && d.estado !== "anulado" && linhas.some((l) => l.qtd_pendente > 0)
    && (await listarTipos(true)).some((t) => t.natureza === seguinte && podeTipoDoc(s, t.id, "criar")) ? seguinte : null;
  const paraTransformar = transformar && d.estado === "fechado" && !d.fornecedor_id ? await listaFornecedoresAtivos() : undefined;
  const campos = { documento_id: d.id };
  const n = numeroDoc(d.tipo_codigo, d.serie, d.numero);
  const ivaPadrao = linhas.at(-1)?.iva_pct ?? 23;
  const obrasForm = obras.some((o) => o.id === d.obra_id) ? obras : [...obras, { id: d.obra_id, codigo: d.obra_codigo, nome: d.obra_nome }];

  return (
    <div className="space-y-4">
      <Link href={`/documentos-emitidos${d.natureza === "requisicao" ? "?natureza=requisicao" : ""}`} className="text-sm text-brand-ink hover:underline print:hidden">← Voltar à lista</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold"><span className="font-mono">{n}</span> <EstadoDoc estado={d.estado} /></h1>
          <p className="text-muted">
            {d.tipo_nome} · {dataPt(d.data)} · obra <strong className="text-ink">{d.obra_codigo}</strong> {d.obra_nome}
            {d.entidade && <> · {d.entidade}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Link href={`/documentos-emitidos/${d.id}/imprimir`} className="btn-sec">Imprimir / Gerar PDF</Link>
          {podeDoc(s, d, "criar") && <BotaoDoc acao="duplicar" campos={campos} texto="Duplicar" sec confirmar="Duplicar este documento?" />}
          {editar && <BotaoDoc acao="estado" campos={{ ...campos, para: "fechar" }} texto="Fechar documento" confirmar="Fechar? Depois de fechado deixa de se poder alterar." />}
          {d.estado === "fechado" && !temDestinos && !guia?.at_codigo && podeDoc(s, d, "editar") && <BotaoDoc acao="estado" campos={{ ...campos, para: "reabrir" }} texto="Reabrir" sec />}
          {d.estado !== "anulado" && !temDestinos && podeDoc(s, d, "anular") && <BotaoDoc acao="estado" campos={{ ...campos, para: "anular" }} texto="Anular" sec confirmar="Anular este documento?" />}
        </div>
      </div>

      {transformar && (
        <section className="cartao space-y-2 print:hidden">
          <h2 className="font-semibold">Transformar em {NATUREZAS[transformar].toLowerCase()}</h2>
          {d.estado === "fechado" ? (
            <>
              <FormTransformar documentoId={d.id} para={NATUREZAS[transformar]} fornecedores={paraTransformar} />
              <p className="text-xs text-muted">Leva as quantidades pendentes. O que retirar do novo documento volta a ficar pendente aqui{transformar === "encomenda" && ", para encomendar a outro fornecedor"}.</p>
            </>
          ) : <p className="text-sm text-muted">Feche este documento para o transformar.</p>}
        </section>
      )}

      {transporte && d.estado !== "anulado" && (
        <section className="cartao space-y-2">
          <h2 className="font-semibold">Comunicação à AT</h2>
          {guia?.at_codigo
            ? <p>Código da AT: <strong className="font-mono">{guia.at_codigo}</strong> <span className="text-sm text-muted">· registado{guia.at_autor && ` por ${guia.at_autor}`} em {dataPt(guia.at_registado_em, true)}</span></p>
            : <p className="text-sm text-warning">{d.estado === "aberto" ? "Feche a guia para depois registar o código da AT." : "Sem código da AT: esta guia ainda não serve para acompanhar o material."}</p>}
          {d.estado === "fechado" && podeDoc(s, d, "editar") && <FormCodigoAt documentoId={d.id} codigo={guia?.at_codigo ?? null} />}
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-4">
        {([["Base de incidência", euro(d.total_liquido)], ["IVA", euro(d.total_iva)], ["Total do documento", euro(d.total_liquido + d.total_iva)],
           ["Linhas pendentes", String(linhas.filter((l) => l.qtd_pendente > 0).length)]] as const).map(([k, v]) => (
          <div key={k} className="cartao"><div className="text-xs text-muted">{k}</div><div className="text-xl font-bold tabular-nums">{v}</div></div>
        ))}
      </div>

      <section className="cartao space-y-3 p-0">
        <h2 className="px-4 pt-4 font-semibold">Linhas</h2>
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead>
              <tr><th>Ref.</th><th>Designação</th><th className="text-right">Qtd.</th><th>Un.</th><th className="text-right">Preço</th>
                <th className="text-right">Desc.</th><th className="text-right">IVA</th><th className="text-right">Total líquido</th>
                <th className="text-right">Satisfeita</th><th className="text-right">Pendente</th><th>Origens / destinos</th>{editar && <th />}</tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap font-mono text-xs">{l.referencia ?? ""}</td>
                  <td className="min-w-56">
                    {l.designacao}
                    {editar && (
                      <details className="mt-1 text-xs"><summary className="cursor-pointer text-brand-ink">Editar</summary><div className="mt-2"><EditarLinha documentoId={d.id} l={l} /></div></details>
                    )}
                  </td>
                  <td className="text-right tabular-nums">{qtd(l.quantidade)}</td>
                  <td className="text-xs">{l.unidade}</td>
                  <td className={`whitespace-nowrap text-right tabular-nums ${l.preco_unitario === 0 ? "font-semibold text-negative" : ""}`}>{euro(l.preco_unitario, 4).replace(/(,\d\d)00(\s€)/, "$1$2")}</td>
                  <td className="text-right text-xs tabular-nums">{l.desconto_pct ? pct(l.desconto_pct) : ""}</td>
                  <td className="whitespace-nowrap text-right text-xs tabular-nums">{pct(l.iva_pct)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{euro(l.total_liquido)}</td>
                  <td className="text-right tabular-nums text-xs">{qtd(l.qtd_satisfeita)}</td>
                  <td className={`text-right tabular-nums text-xs ${l.qtd_pendente > 0 ? "text-warning font-semibold" : "text-positive"}`}>{qtd(l.qtd_pendente)}</td>
                  <td className="text-xs">
                    {l.origens.map((o) => <div key={"o" + o.documento_id}>← <Link href={`/documentos-emitidos/${o.documento_id}`} className="text-brand-ink hover:underline">{o.numero}</Link> ({qtd(o.quantidade)})</div>)}
                    {l.destinos.map((o) => <div key={"d" + o.documento_id}>→ <Link href={`/documentos-emitidos/${o.documento_id}`} className="text-brand-ink hover:underline">{o.numero}</Link> ({qtd(o.quantidade)})</div>)}
                  </td>
                  {editar && <td>{!l.destinos.length && <BotaoDoc acao="removerLinha" campos={{ ...campos, linha_id: l.id }} texto="Remover" sec />}</td>}
                </tr>
              ))}
              {!linhas.length && <tr><td colSpan={12} className="text-center text-sm text-muted">Ainda sem linhas.</td></tr>}
            </tbody>
          </table>
        </div>
        {linhas.length > 0 && <Totais t={totaisDoc(linhas)} />}
        {editar && <div className="border-t border-line p-4"><FormLinhaDoc documentoId={d.id} artigos={artigos.map((a) => ({ id: a.id, referencia: a.referencia, designacao: a.designacao, unidade: a.unidade, preco_custo: a.preco_custo, do_fornecedor: precos.get(a.id) }))} unidades={unidades} ivaPadrao={ivaPadrao} /></div>}
      </section>

      {editar && (
        <>
          <details className="cartao">
            <summary className="cursor-pointer font-semibold">Importar linhas de outro documento ({pendentes.length} pendentes)</summary>
            <div className="mt-3"><FormImportarLinhas documentoId={d.id} linhas={pendentes} /></div>
          </details>
          <details className="cartao">
            <summary className="cursor-pointer font-semibold">Importar linhas de um Excel</summary>
            <div className="mt-3"><FormImportarXls documentoId={d.id} /></div>
          </details>
        </>
      )}

      <section className="cartao space-y-2">
        <h2 className="font-semibold">Documentos associados</h2>
        {ligados.map((x) => (
          <Link key={x.id + x.relacao} href={`/documentos-emitidos/${x.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 text-sm last:border-0 hover:bg-brand-tint/40">
            <span>{x.relacao === "origem" ? "← origem" : "→ destino"} · <span className="font-mono font-semibold">{numeroDoc(x.tipo_codigo, x.serie, x.numero)}</span> · {x.tipo_nome} · {dataPt(x.data)}</span>
            <span className="flex items-center gap-2"><EstadoDoc estado={x.estado} /><span className="tabular-nums">{euro(x.total_liquido)}</span></span>
          </Link>
        ))}
        {!ligados.length && <p className="text-sm text-muted">Sem documentos ligados.</p>}
      </section>

      <section className="cartao space-y-3">
        <h2 className="font-semibold">Cabeçalho</h2>
        {editar ? (
          <FormDocumento
            d={{ id: d.id, tipo_id: d.tipo_id, serie_id: d.serie_id, data: d.data, obra_id: d.obra_id, cliente_id: d.cliente_id, fornecedor_id: d.fornecedor_id,
              morada_descarga_id: d.morada_descarga_id, responsavel_id: d.responsavel_id, observacoes: d.observacoes }}
            tipos={tipos.filter((t) => t.id === d.tipo_id)} series={series} obras={obrasForm.map((o) => ({ id: o.id, codigo: o.codigo, nome: o.nome }))}
            fornecedores={fornecedores} clientes={clientes} moradas={moradas} responsaveis={responsaveis} guia={guia} matriculas={matriculas} />
        ) : (
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            {([["Tipo", `${d.tipo_nome} (${NATUREZAS[d.natureza as keyof typeof NATUREZAS] ?? d.natureza})`], ["Entidade", d.entidade ? `${d.entidade} · ${TIPOS_ENTIDADE[d.tipo_entidade as keyof typeof TIPOS_ENTIDADE]}` : guia?.empresa?.nome ?? "Interno"],
               ...(guia ? [["Morada de carga", linhaMorada(guia.carga)], ["Início do transporte", dataHoraLocal(guia.inicio_transporte)], ["Matrícula", guia.matricula]] : []),
               ["Morada de descarga", linhaMorada(d.morada)],
               ["Responsável da obra", d.responsavel], ["Criado por", d.autor], ["Fechado em", d.fechado_em ? dataPt(d.fechado_em) : null],
               ["Observações", d.observacoes]] as [string, string | null][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="whitespace-pre-line">{v || "—"}</dd></div>
            ))}
          </dl>
        )}
        {d.obriga_morada_descarga && !d.morada_descarga_id && d.estado === "aberto" && <p className="text-sm text-warning">Este tipo de documento obriga a morada de descarga antes de fechar.</p>}
      </section>
    </div>
  );
}
