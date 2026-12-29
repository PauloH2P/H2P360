import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { linhasContrato, obraDoAuto, type LinhaContrato } from "@/lib/dados/financeiro";
import { euro, qtd } from "@/lib/compras";
import { TIPOS_AUTO, eTipoAuto, type TipoAuto } from "@/lib/financeiro";
import { Cabecalho, Campo, lerId } from "@/components/Campos";
import { Separadores, Valor } from "@/components/Financeiro";
import { FormAcao } from "@/components/FormAcao";
import { apagarLinhaContrato, guardarLinhaContrato, importarContrato } from "../../../financeiro-acoes";

function FormLinha({ l, obra, tipo }: { l?: LinhaContrato; obra: string; tipo: TipoAuto }) {
  return (
    <FormAcao acao={guardarLinhaContrato} botao={l ? "Guardar artigo" : "Acrescentar artigo"} limpar={!l} className="grid gap-3 sm:grid-cols-6">
      {l && <input type="hidden" name="id" value={l.id} />}
      <input type="hidden" name="obra_id" value={obra} /><input type="hidden" name="tipo" value={tipo} />
      <Campo nome="artigo" rotulo="Pos." valor={l?.artigo} maxLength={50} />
      <Campo nome="descricao" rotulo="Designação *" valor={l?.descricao} maxLength={2000} required largo />
      <Campo nome="unidade" rotulo="Unidade" valor={l?.unidade} maxLength={10} />
      <Campo nome="quantidade" rotulo="Quantidade" valor={l?.quantidade} inputMode="decimal" />
      <Campo nome="preco_unit" rotulo="Preço unit. (€)" valor={l?.preco_unit} inputMode="decimal" />
    </FormAcao>
  );
}

/** Artigos do contrato de uma obra, que são as linhas dos autos. */
export default async function ContratoPage({ params, searchParams }: PageProps<"/faturacao/contrato/[obra]">) {
  const s = await exigir("autos", "ver");
  const o = await obraDoAuto((await params).obra);
  if (!o) notFound();
  const sp = await searchParams;
  const tipo: TipoAuto = eTipoAuto(sp.tipo) ? sp.tipo : "contratual";
  const linhas = await linhasContrato(o.id, tipo);
  const editar = podeTodos(s, "autos", "editar"), escolhida = linhas.find((l) => l.id === lerId(sp.linha));
  const total = linhas.reduce((t, l) => t + (l.quantidade ?? 0) * (l.preco_unit ?? 0), 0), base = `/faturacao/contrato/${o.id}?tipo=${tipo}`;
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Artigos do contrato" voltar={<Link href={`/faturacao?ver=autos&obra=${o.id}`} className="text-sm text-brand-ink hover:underline">← Autos de {o.codigo}</Link>} />
      <p className="text-sm"><span className="font-mono">{o.codigo}</span> · {o.nome}{o.cliente && ` · ${o.cliente}`}</p>
      <Separadores rotulo="Tipo de artigos" atual={tipo} opcoes={Object.entries(TIPOS_AUTO).map(([v, r]) => ({ v, r, href: `/faturacao/contrato/${o.id}?tipo=${v}` }))} />
      {podeTodos(s, "autos", "criar") && (
        <section className="cartao"><h2 className="font-semibold">Importar do Excel</h2>
          <p className="my-3 text-sm text-muted">Aceita o ficheiro dos autos da obra, com os autos já feitos e a folha de trabalhos a mais, ou um orçamento com descrição, quantidade e preço de venda. Importar de novo só é possível enquanto não houver quantidades medidas.</p>
          <FormAcao acao={importarContrato} botao="Importar">
            <input type="hidden" name="obra_id" value={o.id} />
            <div className="col-span-full"><label className="rotulo" htmlFor="ficheiro">Ficheiro Excel *</label><input id="ficheiro" name="ficheiro" type="file" accept=".xlsx,.xlsm" required className="campo" /></div>
            <label className="col-span-full flex items-center gap-2 text-sm"><input type="checkbox" name="aprovados" value="1" />Marcar como aprovados todos os autos do ficheiro, menos o último</label>
          </FormAcao>
        </section>
      )}
      {editar && (escolhida ? (
        <section className="cartao space-y-3"><div className="flex justify-between"><h2 className="font-semibold">Alterar artigo</h2><Link href={base} className="text-sm text-brand-ink hover:underline">Fechar</Link></div>
          <FormLinha key={escolhida.id} l={escolhida} obra={o.id} tipo={tipo} />
          {!escolhida.medido && <FormAcao acao={apagarLinhaContrato} botao="Apagar artigo" sec confirmar="O artigo é apagado."><input type="hidden" name="id" value={escolhida.id} /><input type="hidden" name="obra_id" value={o.id} /></FormAcao>}
        </section>
      ) : (
        <details className="cartao"><summary className="cursor-pointer font-semibold">Acrescentar artigo</summary><p className="my-3 text-sm text-muted">Sem quantidade nem preço, a linha fica como título.</p><FormLinha obra={o.id} tipo={tipo} /></details>
      ))}
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Pos.</th><th>Designação</th><th>Un.</th><th className="text-right">Quantidade</th><th className="text-right">Preço unit.</th><th className="text-right">Valor</th><th className="text-right">Medido</th>{editar && <th />}</tr></thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className={l.quantidade === null ? "bg-surface-100 font-semibold" : "align-top"}>
                <td className="font-mono text-xs">{l.artigo}</td>
                {l.quantidade === null ? <td colSpan={6}>{l.descricao}</td> : (
                  <><td className="whitespace-pre-line">{l.descricao}</td><td>{l.unidade}</td><td className="text-right tabular-nums">{qtd(l.quantidade)}</td><Valor v={l.preco_unit ?? 0} /><Valor v={l.quantidade * (l.preco_unit ?? 0)} /><td className="text-right tabular-nums">{l.medido ? qtd(l.medido) : "—"}</td></>
                )}
                {editar && <td className="text-sm"><Link href={`${base}&linha=${l.id}`} className="font-normal text-brand-ink hover:underline">Alterar</Link></td>}
              </tr>
            ))}
            {!linhas.length && <tr><td colSpan={8} className="text-sm text-muted">Sem artigos. Importe o Excel dos autos ou acrescente-os à mão.</td></tr>}
          </tbody>
          {linhas.length > 0 && <tfoot><tr className="font-semibold"><td colSpan={5}>Total do contrato, sem IVA</td><td className="whitespace-nowrap text-right tabular-nums">{euro(total)}</td><td colSpan={2} /></tr></tfoot>}
        </table>
      </div>
    </div>
  );
}
