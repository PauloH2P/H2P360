import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarPropostas, obterOrcamento, proximoCodigoObra, versoesDe } from "@/lib/dados/comercial";
import { empresasParaEscolher } from "@/lib/dados/empresas";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { ESTADOS_ORCAMENTO, nomeVersao } from "@/lib/fluxo";
import { euro } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Campo, Escolha, Pilula, hojePt, opcoesNome } from "@/components/Campos";
import { FormAcao } from "@/components/FormAcao";
import { CORES_ORCAMENTO, CamposOrcamento } from "@/components/Orcamento";
import { MapaQuantidades } from "@/components/MapaQuantidades";
import { EscolherPasta } from "@/components/EscolherPasta";
import { localProposto, sharepointConfigurado } from "@/lib/dados/sharepoint";
import { adjudicarOrcamento, guardarOrcamento, guardarVersao, novaVersao } from "../../fluxo-acoes";

export default async function OrcamentoPage({ params }: PageProps<"/orcamentos/[id]">) {
  const { id } = await params;
  const s = await exigir("comercial", "ver");
  const o = await obterOrcamento(id);
  if (!o) notFound();
  const editar = podeTodos(s, "comercial", "editar");
  const aberto = o.estado !== "adjudicado" && o.estado !== "perdido";
  const adjudicar = aberto && podeTodos(s, "comercial", "aprovar") && podeTodos(s, "obras", "criar");
  const [versoes, propostas, clientes, pessoas, codigo, localPasta] = await Promise.all([
    versoesDe(id), listarPropostas({ orcamentoId: id }), editar ? empresasParaEscolher("cliente") : [],
    editar || adjudicar ? listaColaboradores() : [], adjudicar ? proximoCodigoObra() : "", adjudicar ? localProposto() : null,
  ]);
  const ligado = await sharepointConfigurado();
  const pasta = ligado ? `/pasta/orcamentos/${id}` : o.pasta_sharepoint;
  const ultima = versoes[0];
  const comValor = versoes.filter((v) => v.valor !== null);
  return (
    <div className="space-y-4">
      <Cabecalho titulo={<><span className="font-mono">{o.numero}</span> · {o.nome}</>} voltar={<Link href="/orcamentos" className="text-sm text-brand-ink hover:underline">← Orçamentos</Link>}>
        <Pilula cor={CORES_ORCAMENTO[o.estado] ?? "neutro"}>{ESTADOS_ORCAMENTO[o.estado as keyof typeof ESTADOS_ORCAMENTO]}</Pilula>
      </Cabecalho>
      <p className="text-sm text-muted">
        Pedido por {o.cliente}{o.pedido_por && ` (${o.pedido_por})`} em {dataPt(o.data_pedido)}
        {o.data_limite && <> · entregar até {dataPt(o.data_limite)}</>}
        {pasta && <> · <a href={pasta} target="_blank" rel="noopener noreferrer" className="text-brand-ink hover:underline">pasta</a></>}
        {o.obra_id && <> · <Link href={`/obras/${o.obra_id}`} className="text-brand-ink hover:underline">obra {o.obra_codigo}</Link></>}
      </p>

      <section className="cartao space-y-3">
        <h2 className="font-semibold">Versões</h2>
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Versão</th><th className="text-right">Valor</th><th className="text-right">Seco</th><th className="text-right">Margem</th><th>Enviada em</th><th>Notas</th></tr></thead>
            <tbody>
              {versoes.map((v) => (
                <tr key={v.id}>
                  <td className="font-semibold">{nomeVersao(v.versao)} {v.adjudicada && <Pilula cor="ok">Adjudicada</Pilula>}</td>
                  <td className="text-right tabular-nums">{euro(v.valor)}</td>
                  <td className="text-right tabular-nums">{euro(v.seco)}</td>
                  <td className="text-right tabular-nums">{v.valor && v.seco !== null ? `${((1 - v.seco / v.valor) * 100).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} %` : "—"}</td>
                  <td className="text-xs">{dataPt(v.data_envio)}</td>
                  <td className="text-xs">{v.notas ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editar && aberto && ultima && (
          <>
            <h3 className="text-sm font-semibold">Valores da versão {nomeVersao(ultima.versao)}</h3>
            <FormAcao key={ultima.id} acao={guardarVersao} botao="Guardar versão" className="grid gap-3 sm:grid-cols-4">
              <input type="hidden" name="id" value={id} /><input type="hidden" name="versao_id" value={ultima.id} />
              <Campo nome="valor" rotulo="Valor (€)" valor={ultima.valor} inputMode="decimal" />
              <Campo nome="seco" rotulo="Seco (€)" valor={ultima.seco} inputMode="decimal" />
              <Campo nome="data_envio" rotulo="Data de envio" type="date" valor={ultima.data_envio ?? hojePt()} />
              <Campo nome="notas" id="notas_versao" rotulo="Notas" valor={ultima.notas} maxLength={2000} />
            </FormAcao>
            <FormAcao acao={novaVersao} botao={`Criar versão ${nomeVersao(ultima.versao + 1)}`} sec confirmar={`A versão ${nomeVersao(ultima.versao)} deixa de se poder alterar.`}>
              <input type="hidden" name="id" value={id} />
            </FormAcao>
          </>
        )}
      </section>

      {adjudicar && (
        <section className="cartao space-y-3">
          <h2 className="font-semibold">Adjudicar e abrir obra</h2>
          {!comValor.length ? <p className="text-sm text-muted">Indique primeiro o valor de uma versão.</p> : (
            <>
              <p className="text-sm text-muted">Abre a obra em PRODUÇÃO com o cliente, o valor, a margem e a pasta deste orçamento.</p>
              <FormAcao acao={adjudicarOrcamento} botao="Adjudicar e abrir obra" confirmar="Depois de adjudicado, o orçamento fecha.">
                <input type="hidden" name="id" value={id} />
                <Escolha nome="versao_id" rotulo="Versão adjudicada *" valor={comValor[0].id} opcoes={comValor.map((v) => ({ v: v.id, r: `${nomeVersao(v.versao)} · ${euro(v.valor)}` }))} required />
                <Campo nome="data" rotulo="Data da adjudicação *" type="date" valor={hojePt()} required />
                <Campo nome="codigo" rotulo="Código da obra *" valor={codigo} required maxLength={7} />
                <Campo nome="localidade" rotulo="Localidade *" required maxLength={100} />
                <Escolha nome="diretor_obra_id" rotulo="Diretor de obra *" vazio="Escolher…" opcoes={opcoesNome(pessoas)} required />
                {localPasta && <EscolherPasta inicial={localPasta} opcional />}
              </FormAcao>
            </>
          )}
        </section>
      )}

      {editar && aberto && ligado && (
        <section className="cartao space-y-2">
          <h2 className="font-semibold">Mapa de quantidades</h2>
          <p className="text-sm text-muted">Copia o Excel do cliente, que está em 01_ConsultasClientes, para a folha Orç_SECOS do Excel de 02_Processo e dá uma sigla a cada artigo. Se a folha já tiver artigos, não altera nada.</p>
          <MapaQuantidades id={id} />
        </section>
      )}

      <section className="cartao space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Propostas de fornecedores ({propostas.length})</h2>
          {aberto && podeTodos(s, "propostas", "criar") && <Link href={`/propostas?orcamento=${id}`} className="btn-sec">Pedir proposta</Link>}
        </div>
        <ul className="divide-y divide-line text-sm">
          {propostas.map((p) => (
            <li key={p.id} className="flex flex-wrap justify-between gap-2 py-1.5">
              <span>{p.fornecedor}{p.familia && <span className="text-muted"> · {p.familia}</span>}</span>
              <span className="tabular-nums">{p.data_rececao ? euro(p.total) : <span className="text-warning">pedida em {dataPt(p.data_pedido)}</span>}</span>
            </li>
          ))}
        </ul>
      </section>

      {editar && (
        <details className="cartao">
          <summary className="cursor-pointer font-semibold">Editar dados do orçamento</summary>
          <div className="mt-3">
            <FormAcao acao={guardarOrcamento} botao="Guardar orçamento">
              <input type="hidden" name="id" value={id} />
              <CamposOrcamento o={o} clientes={clientes} pessoas={pessoas} />
              {o.estado === "adjudicado" ? <input type="hidden" name="estado" value="adjudicado" /> : (
                <Escolha nome="estado" rotulo="Estado" valor={o.estado} opcoes={Object.entries(ESTADOS_ORCAMENTO).filter(([v]) => v !== "adjudicado").map(([v, r]) => ({ v, r }))} />
              )}
            </FormAcao>
          </div>
        </details>
      )}
    </div>
  );
}
