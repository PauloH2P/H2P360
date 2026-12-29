import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { mesCurto, mesDoAuto, nomeDiaSemana, porDia, totalLinha } from "@/lib/autos-horas";
import { funcionariosDe, linhasAuto, obterAuto } from "@/lib/dados/autos-horas";
import { listaObras } from "@/lib/dados/compras";
import { empresasParaEscolher } from "@/lib/dados/empresas";
import { sharepointConfigurado } from "@/lib/dados/sharepoint";
import { leituraConfigurada } from "@/lib/leitura-ia";
import { euro, horasPt } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { AutoHoras } from "@/components/AutoHoras";
import { Cabecalho, Pilula } from "@/components/Campos";
import { ExcelSharepoint } from "@/components/ExcelSharepoint";
import { FormAcao } from "@/components/FormAcao";
import { apagarAutoHoras, atualizarExcelAutoHoras, reabrirAutoHoras, validarAutoHoras } from "../../autos-acoes";

/** Garante que a escolha atual aparece na lista, mesmo que a obra já esteja fechada ou a empresa inativa. */
const comAtual = (l: { id: string; nome: string }[], id: string, nome: string) => (l.some((x) => x.id === id) ? l : [{ id, nome }, ...l]);

export default async function AutoHorasPage({ params, searchParams }: PageProps<"/autos-horas/[id]">) {
  const s = await exigir("autos_horas", "ver");
  const { id } = await params;
  const [a, sp] = await Promise.all([obterAuto(id), searchParams]);
  if (!a) notFound();
  const [linhas, sharepoint] = await Promise.all([linhasAuto(id), sharepointConfigurado()]);
  const editar = podeTodos(s, "autos_horas", "editar");
  const titulo = `Auto ${mesCurto(mesDoAuto(a.inicio, a.fim))} · ${a.empresa}`;

  if (sp.editar === "1" && editar && !a.validado_em) {
    const [obras, empresas, leituraAtiva] = await Promise.all([listaObras(), empresasParaEscolher("sub"), leituraConfigurada()]);
    return (
      <div className="space-y-4">
        <Cabecalho titulo={titulo} voltar={<Link href={`/autos-horas/${id}`} className="text-sm text-brand-ink hover:underline">← Voltar sem guardar</Link>} />
        <AutoHoras obras={comAtual(obras.map((o) => ({ id: o.id, nome: `${o.codigo} · ${o.nome}` })), a.obra_id, `${a.obra} · ${a.obra_nome}`)} empresas={comAtual([...empresas], a.empresa_id, a.empresa)}
          inicial={{ ...a, funcionarios: funcionariosDe(linhas) }} leituraAtiva={leituraAtiva} arquivar={sharepoint} />
      </div>
    );
  }
  const oculto = <input type="hidden" name="id" value={id} />;
  return (
    <div className="space-y-4">
      <Cabecalho titulo={titulo} voltar={<Link href="/autos-horas" className="text-sm text-brand-ink hover:underline">← Autos de Subempreiteiros</Link>}>
        {a.validado_em ? <Pilula cor="ok">Validado</Pilula> : <Pilula cor="aviso">Por validar</Pilula>}
        {editar && !a.validado_em && <Link href={`/autos-horas/${id}?editar=1`} className="btn-sec">Alterar</Link>}
        <a href={`/autos-horas/${id}/excel`} download className="btn-sec">Descarregar Excel</a>
      </Cabecalho>
      <p className="text-sm text-muted">Obra <Link href={`/obras/${a.obra_id}`} className="text-brand-ink hover:underline">{a.obra} · {a.obra_nome}</Link> · {dataPt(a.inicio)} a {dataPt(a.fim)}{a.original_link && <> · <a href={a.original_link} target="_blank" rel="noreferrer" className="text-brand-ink hover:underline">mapa do subempreiteiro</a></>}</p>
      {sp.arquivo === "erro" && !a.original_link && <p className="text-sm font-semibold text-negative" role="alert">O auto foi guardado, mas o mapa do subempreiteiro não ficou arquivado no SharePoint. Guarde-o na pasta da obra.</p>}
      {(sharepoint || a.excel_link) && <ExcelSharepoint id={id} registo={a} acao={editar && sharepoint ? atualizarExcelAutoHoras : undefined} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([["Horas", horasPt(a.horas), a.horas_original, a.horas_original !== null && `Mapa: ${horasPt(a.horas_original)}`, a.horas], ["Valor", euro(a.valor), a.valor_original, a.valor_original !== null && `Mapa: ${euro(a.valor_original)}`, a.valor]] as const).map(([t, v, doMapa, nota, n]) => (
          <div key={t} className="cartao"><div className="text-xs text-muted">{t}</div><div className="text-xl font-bold tabular-nums">{v}</div>
            {nota && <div className={`text-xs ${Math.abs(doMapa! - n) > 0.05 ? "font-semibold text-negative" : "text-muted"}`}>{nota}</div>}</div>
        ))}
      </div>

      <section className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Data</th><th>Dia semana</th><th>Funcionário</th><th className="text-right">Horas</th><th className="text-right">Valor</th><th className="text-right">Total</th></tr></thead>
          <tbody>
            {porDia(a.inicio, a.fim, linhas).flatMap(({ data, linhas: l }) => (l.length ? l : [null]).map((x, i) => (
              <tr key={`${data}-${i}`} className={x ? undefined : "text-muted"}>
                <td className="whitespace-nowrap text-xs tabular-nums">{i === 0 && dataPt(data)}</td><td className="text-xs">{i === 0 && nomeDiaSemana(data)}</td>
                <td>{x?.funcionario}</td><td className="text-right tabular-nums">{x && horasPt(x.horas)}</td><td className="text-right tabular-nums">{x && euro(x.valor_hora)}</td><td className="text-right tabular-nums">{x && euro(totalLinha(x))}</td>
              </tr>
            )))}
          </tbody>
          <tfoot><tr className="font-semibold"><td colSpan={3}>Total</td><td className="text-right tabular-nums">{horasPt(a.horas)}</td><td /><td className="text-right tabular-nums">{euro(a.valor)}</td></tr></tfoot>
        </table>
      </section>
      {a.observacoes && <p className="cartao whitespace-pre-line text-sm"><span className="font-semibold">Observações: </span>{a.observacoes}</p>}

      <section className="flex flex-wrap items-start gap-4">
        {podeTodos(s, "autos_horas", "aprovar") && (a.validado_em
          ? <><p className="text-sm">Validado por {a.validado_por ?? "—"} em {dataPt(a.validado_em)}.</p><FormAcao acao={reabrirAutoHoras} botao="Reabrir" sec confirmar="O auto volta a poder ser alterado." className="grid gap-2">{oculto}</FormAcao></>
          : <FormAcao acao={validarAutoHoras} botao="Validar auto" className="grid gap-2">{oculto}</FormAcao>)}
        {!a.validado_em && podeTodos(s, "autos_horas", "anular") && <FormAcao acao={apagarAutoHoras} botao="Apagar auto" sec confirmar="O auto e as suas horas são apagados da app." className="grid gap-2">{oculto}</FormAcao>}
      </section>
    </div>
  );
}
