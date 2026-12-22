import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { faturadoPorObra, listarAutos, type Auto } from "@/lib/dados/financeiro";
import { listaObras } from "@/lib/dados/compras";
import { euro } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Campo, Escolha, Pilula, hojePt, lerId, opcoesObra } from "@/components/Campos";
import { FormAcao } from "@/components/FormAcao";
import { apagarAuto, guardarAuto } from "../fluxo-acoes";

const mesPt = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });

function CamposAuto({ a, obras, mes }: { a?: Auto; obras: { id: string; codigo: string; nome: string }[]; mes: string }) {
  const p = a?.id ?? "novo";
  return (
    <>
      {a && <input type="hidden" name="id" value={a.id} />}
      <Escolha nome="obra_id" id={`o-${p}`} rotulo="Obra *" valor={a?.obra_id} vazio="Escolher…" opcoes={opcoesObra(obras)} required />
      <Campo nome="numero" id={`n-${p}`} rotulo="Auto n.º *" type="number" min={1} max={999} valor={a?.numero} required />
      <Campo nome="mes" id={`m-${p}`} rotulo="Mês *" type="month" valor={a?.mes ?? mes} placeholder="AAAA-MM" required />
      <Campo nome="n_fatura" id={`f-${p}`} rotulo="N.º da fatura" valor={a?.n_fatura} maxLength={50} />
      <Campo nome="valor_enviado" id={`e-${p}`} rotulo="Valor enviado (€) *" valor={a?.valor_enviado} inputMode="decimal" required />
      <Campo nome="data_envio" id={`de-${p}`} rotulo="Data de envio" type="date" valor={a?.data_envio} />
      <Campo nome="valor_aprovado" id={`a-${p}`} rotulo="Valor aprovado (€)" valor={a?.valor_aprovado} inputMode="decimal" />
      <Campo nome="data_aprovacao" id={`da-${p}`} rotulo="Data de aprovação" type="date" valor={a?.data_aprovacao} />
      <Campo nome="notas" id={`t-${p}`} rotulo="Notas" valor={a?.notas} maxLength={1000} largo />
    </>
  );
}

/** FINANCEIRO > Faturação: autos por mês e obra, enviados e aprovados. */
export default async function FaturacaoPage({ searchParams }: PageProps<"/faturacao">) {
  const s = await exigir("autos", "ver");
  const sp = await searchParams;
  const hoje = hojePt();
  const ano = typeof sp.ano === "string" && /^20\d{2}$/.test(sp.ano) ? Number(sp.ano) : Number(hoje.slice(0, 4));
  const obra = lerId(sp.obra);
  const [autos, obras, porObra] = await Promise.all([listarAutos({ ano, obraId: obra }), listaObras(), faturadoPorObra()]);
  const editar = podeTodos(s, "autos", "editar");
  const apagar = podeTodos(s, "autos", "anular");
  const meses = [...new Set(autos.map((a) => a.mes))];
  const soma = (l: Auto[], k: "valor_enviado" | "valor_aprovado") => l.reduce((t, a) => t + (a[k] ?? 0), 0);
  const resumo = porObra.filter((o) => !obra || o.id === obra);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Faturação" />
      <form className="cartao flex flex-wrap gap-3">
        <input name="ano" type="number" min={2000} max={2099} defaultValue={ano} aria-label="Ano" className="campo w-28" />
        <select name="obra" defaultValue={obra ?? ""} className="campo max-w-sm" aria-label="Obra"><option value="">Todas as obras</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}</select>
        <button className="btn">Filtrar</button>
      </form>
      <div className="grid gap-3 sm:grid-cols-3">
        {([["Autos enviados", soma(autos, "valor_enviado")], ["Autos aprovados", soma(autos, "valor_aprovado")], ["Por aprovar", soma(autos.filter((a) => a.valor_aprovado === null), "valor_enviado")]] as const).map(([t, v]) => (
          <div key={t} className="cartao"><div className="text-xs text-muted">{t} em {ano}</div><div className="text-xl font-bold tabular-nums">{euro(v)}</div></div>
        ))}
      </div>
      {podeTodos(s, "autos", "criar") && (
        <details className="cartao"><summary className="cursor-pointer font-semibold">Registar auto</summary>
          <div className="mt-3"><FormAcao acao={guardarAuto} botao="Registar auto" limpar className="grid gap-3 sm:grid-cols-4"><CamposAuto obras={obras} mes={hoje.slice(0, 7)} /></FormAcao></div>
        </details>
      )}
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Obra</th><th>Auto</th><th className="text-right">Enviado</th><th>Data de envio</th><th className="text-right">Aprovado</th><th>Data de aprovação</th><th>Fatura</th><th /></tr></thead>
          {meses.map((m) => {
            const l = autos.filter((a) => a.mes === m);
            return (
              <tbody key={m}>
                <tr className="bg-surface-100 font-semibold"><td colSpan={2} className="first-letter:uppercase">{mesPt(m)}</td><td className="text-right tabular-nums">{euro(soma(l, "valor_enviado"))}</td><td /><td className="text-right tabular-nums">{euro(soma(l, "valor_aprovado"))}</td><td colSpan={3} /></tr>
                {l.map((a) => (
                  <tr key={a.id} className="align-top">
                    <td><Link href={`/obras/${a.obra_id}`} className="text-brand-ink hover:underline"><span className="font-mono">{a.obra}</span> · {a.obra_nome}</Link></td>
                    <td>{a.numero}</td><td className="text-right tabular-nums">{euro(a.valor_enviado)}</td><td className="text-xs">{dataPt(a.data_envio)}</td>
                    <td className="text-right tabular-nums">{a.valor_aprovado === null ? <Pilula cor="aviso">Por aprovar</Pilula> : euro(a.valor_aprovado)}</td><td className="text-xs">{dataPt(a.data_aprovacao)}</td><td className="text-xs">{a.n_fatura ?? "—"}</td>
                    <td className="text-sm">
                      {(editar || apagar) && (
                        <details><summary className="cursor-pointer text-brand-ink">Alterar</summary>
                          <div className="mt-2 min-w-80 space-y-3">
                            {editar && <FormAcao acao={guardarAuto} botao="Guardar auto" className="grid gap-2 sm:grid-cols-2"><CamposAuto a={a} obras={obras} mes={a.mes} /></FormAcao>}
                            {apagar && <FormAcao acao={apagarAuto} botao="Apagar auto" sec confirmar="O auto é apagado."><input type="hidden" name="id" value={a.id} /></FormAcao>}
                          </div>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
          {!autos.length && <tbody><tr><td colSpan={8} className="text-sm text-muted">Sem autos em {ano}.</td></tr></tbody>}
        </table>
      </div>
      {resumo.length > 0 && (
        <section className="cartao space-y-2">
          <h2 className="font-semibold">Acumulado por obra (todos os anos)</h2>
          <div className="overflow-x-auto"><table className="tabela">
            <thead><tr><th>Obra</th><th className="text-right">Adjudicado</th><th className="text-right">Enviado</th><th className="text-right">Aprovado</th><th className="text-right">Falta faturar</th></tr></thead>
            <tbody>{resumo.map((o) => <tr key={o.id}><td><span className="font-mono">{o.codigo}</span> · {o.nome}</td><td className="text-right tabular-nums">{euro(o.adjudicado)}</td><td className="text-right tabular-nums">{euro(o.enviado)}</td><td className="text-right tabular-nums">{euro(o.aprovado)}</td><td className="text-right tabular-nums">{o.adjudicado === null ? "—" : euro(o.adjudicado - o.aprovado)}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}
