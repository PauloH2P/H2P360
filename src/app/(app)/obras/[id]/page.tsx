import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { empresasParaEscolher } from "@/lib/dados/empresas";
import { maoDeObraDaObra, obterObra, podeNaObra, subempreiteirosDaObra, trabalhadoresDaObra, trabalhadoresParaObra } from "@/lib/dados/obras";
import { documentosDe, tiposDocumento } from "@/lib/dados/documentos";
import { ESTADOS_OBRA, euro, horasPt } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { BotaoRetirarSub, BotaoRetirarTrabalhador, FormObra, FormObraTrabalhador, FormSubempreiteiro } from "@/components/FormsObras";
import { leituraConfigurada } from "@/lib/leitura-ia";
import { JuntarDocumentos } from "@/components/JuntarDocumentos";
import { TabelaDocumentos } from "@/components/Documentos";
import { custosPorObra } from "@/lib/dados/compras";
import { faturadoPorObra } from "@/lib/dados/financeiro";
import { orcamentoDaObra } from "@/lib/dados/comercial";
import { localProposto, sharepointConfigurado } from "@/lib/dados/sharepoint";
import { EscolherPasta } from "@/components/EscolherPasta";
import { TrabalhosMais } from "@/components/TrabalhosMais";
import { trabalhosMaisDaObra } from "@/lib/dados/trabalhos-mais";
import { FormAcao } from "@/components/FormAcao";
import { criarPastaObra } from "../../fluxo-acoes";

function Kpi({ titulo, valor, nota, href }: { titulo: string; valor: string; nota?: string; href?: string }) {
  const corpo = (
    <>
      <div className="text-xs text-muted">{titulo}</div>
      <div className="text-xl font-bold tabular-nums">{valor}</div>
      {nota && <div className="text-xs text-muted">{nota}</div>}
    </>
  );
  return href ? <Link href={href} className="cartao block hover:bg-brand-tint/40">{corpo}</Link> : <div className="cartao">{corpo}</div>;
}

export default async function ObraPage({ params, searchParams }: PageProps<"/obras/[id]">) {
  const { id } = await params;
  const { pasta: avisoPasta } = await searchParams;
  const s = await exigir("obras", "ver", "proprio");
  const o = await obterObra(id);
  if (!o || !podeNaObra(s, o, "ver")) notFound();
  const editar = podeNaObra(s, o, "editar");
  const verCustos = podeTodos(s, "custos", "ver");
  const [subs, mo, docs, tipos, clientes, donos, colaboradores, subsTodos, trabs, paraObra] = await Promise.all([
    subempreiteirosDaObra(id), maoDeObraDaObra(id), documentosDe("obra", id), tiposDocumento(),
    editar ? empresasParaEscolher("cliente") : [], editar ? empresasParaEscolher("dono") : [],
    editar ? listaColaboradores() : [], editar ? empresasParaEscolher("sub") : [],
    trabalhadoresDaObra(id), editar ? trabalhadoresParaObra(id) : [],
  ]);
  const tms = editar || verCustos ? await trabalhosMaisDaObra(id) : [];
  const [[compras], porObra, orcamento] = await Promise.all([verCustos ? custosPorObra(id) : [], verCustos ? faturadoPorObra() : [], orcamentoDaObra(id)]);
  // Ao adjudicar, a obra herda a pasta do orçamento até ter a sua.
  const semPasta = !o.pasta_sharepoint || o.pasta_sharepoint === orcamento?.pasta_sharepoint;
  const [leituraAtiva, guardaFicheiros] = await Promise.all([leituraConfigurada(), sharepointConfigurado()]);
  const pasta = guardaFicheiros ? `/pasta/obras/${id}` : o.pasta_sharepoint;
  const localPasta = editar && semPasta ? await localProposto() : null;
  const faturado = porObra.find((x) => x.id === id);
  const custoMO = mo.reduce((t, x) => t + (x.custo ?? 0), 0);
  const horas = mo.reduce((t, x) => t + x.horas, 0);
  const semCusto = mo.reduce((t, x) => t + x.sem_custo, 0);
  const tmAprovados = tms.filter((t) => t.estado === "aprovado");
  const valorTM = tmAprovados.reduce((t, x) => t + x.valor, 0);
  const valorObra = o.valor_adjudicado == null && !tmAprovados.length ? null : (o.valor_adjudicado ?? 0) + valorTM;
  const margemPrevista = valorObra != null && o.margem_prevista_pct != null ? valorObra * o.margem_prevista_pct / 100 : null;
  const meses = [...new Set(mo.map((x) => x.mes))];

  return (
    <div className="space-y-4">
      <Link href="/obras" className="text-sm text-brand-ink hover:underline">← Obras</Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold"><span className="font-mono">{o.codigo}</span> · {o.nome}</h1>
          <p className="text-muted">
            {o.cliente ?? "sem cliente"}{o.dono_obra && o.dono_obra !== o.cliente && <> · dono de obra {o.dono_obra}</>} · {o.codigo_postal ? `${o.codigo_postal} ` : ""}{o.localidade ?? "sem localidade"}
          </p>
          <p className="text-sm text-muted">
            {ESTADOS_OBRA[o.estado]} · diretor de obra {o.diretor ?? "—"} · encarregado {o.encarregado ?? "—"}
            {pasta && <> · <a href={pasta} target="_blank" rel="noopener noreferrer" className="text-brand-ink hover:underline">pasta da obra</a></>}
            {guardaFicheiros && <> · <a href={`/pasta/qas/${id}`} target="_blank" rel="noopener noreferrer" className="text-brand-ink hover:underline">pasta QAS</a></>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {orcamento && podeTodos(s, "comercial", "ver") && <Link href={`/orcamentos/${orcamento.id}`} className="btn-sec">Orçamento {orcamento.numero}</Link>}
          {podeTodos(s, "mapas", "ver") && <Link href={`/mapas?obra=${o.id}`} className="btn-sec">Mapas comparativos</Link>}
          {podeTodos(s, "bobines", "ver") && <Link href={`/bobines?obra=${o.id}`} className="btn-sec">Bobines</Link>}
          <Link href={`/horas?obra=${o.id}`} className="btn-sec">Horas da obra</Link>
        </div>
      </div>

      {avisoPasta === "erro" && semPasta && <p role="alert" className="cartao text-sm text-negative">A obra foi aberta, mas o SharePoint não conseguiu criar a pasta. Crie-a aqui em baixo.</p>}
      {avisoPasta === "pendente" && <p role="status" className="cartao text-sm text-warning">O SharePoint ainda está a copiar a pasta da obra; fica pronta daqui a pouco.</p>}
      {localPasta && (
        <details className="cartao" open={avisoPasta === "erro"}>
          <summary className="cursor-pointer font-semibold">Criar a pasta da obra no SharePoint</summary>
          <div className="mt-3">
            <FormAcao acao={criarPastaObra} botao="Criar pasta">
              <input type="hidden" name="id" value={o.id} />
              <EscolherPasta inicial={localPasta} />
            </FormAcao>
          </div>
        </details>
      )}

      {verCustos && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Kpi titulo="Valor adjudicado" valor={euro(valorObra)} nota={tmAprovados.length ? `inclui ${euro(valorTM)} de trabalhos a mais` : o.data_adjudicacao ? `em ${dataPt(o.data_adjudicacao)}` : undefined} />
          <Kpi titulo="Margem prevista" valor={euro(margemPrevista)} nota={o.margem_prevista_pct != null ? `${o.margem_prevista_pct.toLocaleString("pt-PT")} %` : "por definir"} />
          <Kpi titulo="Custo de mão de obra" valor={euro(custoMO)} nota={`${horasPt(horas)} h${semCusto ? ` · ${semCusto} registos sem valor/hora` : ""}`} />
          <Kpi titulo="Comprometido (encomendas)" valor={euro(compras?.comprometido ?? 0)} href={`/custos/${o.id}`}
            nota={compras ? `${compras.abertas} em aberto · faturado ${euro(compras.faturado_fornecedores)}` : undefined} />
          <Kpi titulo="Faturado (autos aprovados)" valor={euro(faturado?.aprovado ?? 0)} nota={`enviados ${euro(faturado?.enviado ?? 0)}`} href={podeTodos(s, "autos", "ver") ? `/faturacao?ver=autos&obra=${o.id}` : undefined} />
        </div>
      )}

      {(editar || verCustos) && <TrabalhosMais obraId={o.id} lista={[...tms]} editar={editar} />}

      <div className="cartao space-y-3">
        <h2 className="font-semibold">Mão de obra por mês</h2>
        {mo.length === 0 ? <p className="text-sm text-muted">Ainda sem horas registadas nesta obra.</p> : (
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead><tr><th>Mês</th><th>Pessoa</th><th>Empresa</th><th className="text-right">Horas</th>{verCustos && <th className="text-right">Custo</th>}</tr></thead>
              <tbody>
                {meses.map((m) => mo.filter((x) => x.mes === m).map((x, i, arr) => (
                  <tr key={`${m}-${x.pessoa}`}>
                    {i === 0 && <td rowSpan={arr.length} className="align-top font-mono text-xs">{m}</td>}
                    <td>{x.pessoa}</td>
                    <td className="text-xs">{x.empresa ?? "H2P"}</td>
                    <td className="text-right tabular-nums">{horasPt(x.horas)}</td>
                    {verCustos && <td className="text-right tabular-nums">{x.custo == null ? <span className="text-warning">sem valor/hora</span> : euro(x.custo)}</td>}
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="cartao space-y-3">
        <h2 className="font-semibold">Subempreiteiros na obra</h2>
        {subs.length === 0 ? <p className="text-sm text-muted">Nenhum subempreiteiro nesta obra.</p> : (
          <table className="tabela">
            <thead><tr><th>Empresa</th><th>Trabalhos</th>{verCustos && <th className="text-right">Contratado</th>}{editar && <th />}</tr></thead>
            <tbody>
              {subs.map((x) => (
                <tr key={x.empresa_id}>
                  <td><Link href={`/empresas/${x.empresa_id}`} className="hover:underline">{x.nome}</Link></td>
                  <td className="text-xs">{x.trabalhos ?? "—"}</td>
                  {verCustos && <td className="text-right tabular-nums">{euro(x.valor_contratado)}</td>}
                  {editar && <td><BotaoRetirarSub obraId={o.id} empresaId={x.empresa_id} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {editar && <FormSubempreiteiro obraId={o.id} empresas={subsTodos} />}
      </div>

      <div className="cartao space-y-3">
        <h2 className="font-semibold">Trabalhadores na obra ({trabs.length})</h2>
        {trabs.length === 0 ? <p className="text-sm text-muted">Ainda sem trabalhadores atribuídos.</p> : (
          <table className="tabela">
            <thead><tr><th>Nome</th><th>Empresa</th><th>Categoria</th><th>Função</th>{editar && <th />}</tr></thead>
            <tbody>
              {trabs.map((t) => (
                <tr key={t.colaborador_id}>
                  <td><Link href={`/colaboradores/${t.colaborador_id}`} className="hover:underline">{t.nome}</Link></td>
                  <td className="text-xs">{t.empresa ?? "H2P"}</td>
                  <td className="text-xs">{t.categoria ?? "—"}</td>
                  <td className="text-xs">{t.funcao ?? "—"}</td>
                  {editar && <td><BotaoRetirarTrabalhador obraId={o.id} colaboradorId={t.colaborador_id} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {editar && <FormObraTrabalhador obraId={o.id} pessoas={paraObra} />}
      </div>

      <div className="cartao space-y-3">
        <h2 className="font-semibold">Documentos da obra</h2>
        <TabelaDocumentos docs={docs} apagar={editar} />
        {editar && <JuntarDocumentos tipos={tipos} donos={[{ entidade: "obra", id: o.id, nome: `${o.codigo} · ${o.nome}` }]} leituraAtiva={leituraAtiva} guardaFicheiros={guardaFicheiros} />}
      </div>

      {editar && (
        <details className="cartao">
          <summary className="cursor-pointer font-semibold">Editar ficha da obra</summary>
          <div className="mt-3">
            <FormObra o={o} clientes={clientes} donos={donos} colaboradores={colaboradores} />
          </div>
        </details>
      )}
      {!editar && o.notas && <div className="cartao text-sm text-muted">{o.notas}</div>}
    </div>
  );
}
