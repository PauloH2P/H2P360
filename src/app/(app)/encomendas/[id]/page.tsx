import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import {
  faturasEncomenda, guiasEncomenda, linhasEncomenda, listaFornecedores, listaObras, listarArtigos, obterEncomenda, podeVerEncomenda,
} from "@/lib/dados/compras";
import { alertasEncomenda, euro, numeroEncomenda, pct, qtd } from "@/lib/compras";
import { dataPt } from "@/lib/tipos";
import { codigosUnidades } from "@/lib/dados/tabelas";
import { EstadoEncomenda, Pilulas } from "@/components/Compras";
import { BotaoAcao, FormEncomenda, FormFatura, FormGuia, FormLinha } from "@/components/FormsCompras";

export default async function EncomendaPage({ params }: PageProps<"/encomendas/[id]">) {
  const { id } = await params;
  const s = await exigir("encomendas", "ver", "proprio");
  const e = await obterEncomenda(id);
  if (!e || !podeVerEncomenda(s, e)) notFound();
  const editar = pode(s, "encomendas", "editar", e.criado_por);
  const anular = pode(s, "encomendas", "anular", e.criado_por);
  const [linhas, guias, faturas, obras, fornecedores, artigos, unidades] = await Promise.all([
    linhasEncomenda(id), guiasEncomenda(id), faturasEncomenda(id),
    editar ? listaObras() : [], editar ? listaFornecedores() : [], editar ? listarArtigos({}) : [], editar ? codigosUnidades() : [],
  ]);
  const aberta = ["rascunho", "enviada"].includes(e.estado);
  const recebe = ["enviada", "parcial"].includes(e.estado);
  const fatura = ["enviada", "parcial", "entregue"].includes(e.estado);
  const campos = { encomenda_id: e.id };

  return (
    <div className="space-y-4">
      <Link href="/encomendas" className="text-sm text-brand-ink hover:underline">← Encomendas</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
            <span className="font-mono">{numeroEncomenda(e.ano, e.numero)}</span> <EstadoEncomenda estado={e.estado} />
          </h1>
          <p className="text-muted">
            {e.fornecedor.nome}
            {e.obra && <> · obra <strong className="text-ink">{e.obra.codigo}</strong> {e.obra.nome}</>}
          </p>
          <div className="mt-1"><Pilulas alertas={alertasEncomenda(e)} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {editar && e.estado === "rascunho" && <BotaoAcao acao="estado" campos={{ ...campos, para: "enviada" }} texto="Marcar como enviada" />}
          {editar && e.estado === "enviada" && !guias.length && <BotaoAcao acao="estado" campos={{ ...campos, para: "rascunho" }} texto="Voltar a rascunho" sec />}
          {anular && !guias.length && e.estado !== "anulada" && (
            <BotaoAcao acao="estado" campos={{ ...campos, para: "anulada" }} texto="Anular" sec confirmar="Anular esta encomenda?" />
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[["Total encomendado", e.total], ["Recebido (guias)", e.recebido], ["Faturado", e.faturado], ["Por faturar", Math.max(e.total - e.faturado, 0)]].map(([k, v]) => (
          <div key={k as string} className="cartao">
            <div className="text-xs text-muted">{k}</div>
            <div className="text-xl font-bold tabular-nums">{euro(v as number)}</div>
          </div>
        ))}
      </div>

      <section className="cartao space-y-3 p-0">
        <h2 className="px-4 pt-4 font-semibold">Linhas</h2>
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead>
              <tr><th>Descrição</th><th className="text-right">Qtd.</th><th>Un.</th><th className="text-right">Preço</th>
                <th className="text-right">Desc.</th><th className="text-right">Total</th><th className="text-right">Recebido</th>{editar && aberta && <th />}</tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id}>
                  <td className="min-w-56">{l.referencia && <span className="mr-1 font-mono text-xs text-muted">{l.referencia}</span>}{l.descricao}</td>
                  <td className="text-right tabular-nums">{qtd(l.quantidade)}</td>
                  <td>{l.unidade}</td>
                  <td className={`whitespace-nowrap text-right tabular-nums ${l.preco_unitario === 0 ? "text-negative font-semibold" : ""}`}>{euro(l.preco_unitario, Math.abs(l.preco_unitario * 100 - Math.round(l.preco_unitario * 100)) > 1e-6 ? 4 : 2)}</td>
                  <td className="text-right tabular-nums text-xs">{l.desconto_pct ? pct(l.desconto_pct) : ""}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{euro(l.total)}</td>
                  <td className={`whitespace-nowrap text-right tabular-nums text-xs ${l.recebida >= l.quantidade ? "text-positive" : l.recebida > 0 ? "text-warning" : "text-muted"}`}>
                    {qtd(l.recebida)} / {qtd(l.quantidade)}
                  </td>
                  {editar && aberta && <td><BotaoAcao acao="removerLinha" campos={{ ...campos, linha_id: l.id }} texto="Remover" sec /></td>}
                </tr>
              ))}
              {!linhas.length && <tr><td colSpan={8} className="text-center text-sm text-muted">Ainda sem linhas.</td></tr>}
            </tbody>
          </table>
        </div>
        {editar && aberta && <div className="border-t border-line p-4"><FormLinha encomendaId={e.id} artigos={artigos} unidades={unidades} /></div>}
      </section>

      {(recebe && editar) || guias.length ? (
        <section className="cartao space-y-3">
          <h2 className="font-semibold">Guias de entrada</h2>
          {guias.map((g) => (
            <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 text-sm last:border-0">
              <span><strong>Guia {g.numero_guia}</strong> · {dataPt(g.data)} {g.autor && <span className="text-muted">· {g.autor}</span>} {g.notas && <span className="text-muted">· {g.notas}</span>}</span>
              <span className="flex items-center gap-2">
                <span className="tabular-nums">{euro(g.valor)}</span>
                {editar && e.estado !== "faturada" && <BotaoAcao acao="apagarGuia" campos={{ ...campos, guia_id: g.id }} texto="Apagar" sec confirmar="Apagar a guia?" />}
              </span>
            </div>
          ))}
          {recebe && editar && <FormGuia encomendaId={e.id} linhas={linhas} />}
        </section>
      ) : null}

      {(fatura && editar) || faturas.length ? (
        <section className="cartao space-y-3">
          <h2 className="font-semibold">Faturas do fornecedor</h2>
          {faturas.map((f) => (
            <div key={f.id} className="flex justify-between border-b border-line pb-2 text-sm last:border-0">
              <span><strong>{f.numero}</strong> · {dataPt(f.data)}</span><span className="tabular-nums">{euro(f.valor)}</span>
            </div>
          ))}
          {fatura && editar && <FormFatura encomendaId={e.id} />}
        </section>
      ) : null}

      <section className="cartao space-y-3">
        <h2 className="font-semibold">Dados da encomenda</h2>
        {editar && !["anulada", "faturada"].includes(e.estado) ? (
          <FormEncomenda e={e} obras={obras} fornecedores={fornecedores} />
        ) : (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {([["Data", dataPt(e.data)], ["Entrega prevista", dataPt(e.data_entrega_prevista)], ["Local de entrega", e.local_entrega],
               ["Quem recebe", e.contacto_obra], ["Condições", e.condicoes], ["Notas", e.notas], ["Criada por", e.autor]] as [string, string | null][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v || "—"}</dd></div>
            ))}
          </dl>
        )}
        {!e.fornecedor_email && <p className="text-sm text-warning">O fornecedor não tem email: complete a ficha em Fornecedores.</p>}
      </section>
    </div>
  );
}
