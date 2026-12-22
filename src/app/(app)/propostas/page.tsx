import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarOrcamentos, listarPropostas } from "@/lib/dados/comercial";
import { listaFornecedoresAtivos } from "@/lib/dados/docs";
import { listarFamilias } from "@/lib/dados/compras";
import { euro } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Campo, Escolha, Pilula, hojePt, lerId, lerTexto, opcoesNome } from "@/components/Campos";
import { FormAcao } from "@/components/FormAcao";
import { pedirProposta, receberProposta } from "../fluxo-acoes";

/** COMERCIAL > Propostas Fornecedores: a quem se pediu, quando, quando chegou e para que orçamento. */
export default async function PropostasPage({ searchParams }: PageProps<"/propostas">) {
  const s = await exigir("comercial", "ver");
  const sp = await searchParams;
  const q = lerTexto(sp.q);
  const pendentes = sp.pendentes === "1";
  const orcamento = lerId(sp.orcamento);
  const criar = podeTodos(s, "comercial", "criar");
  const editar = podeTodos(s, "comercial", "editar");
  const verMapas = podeTodos(s, "mapas", "ver");
  const [lista, orcamentos, fornecedores, familias] = await Promise.all([
    listarPropostas({ q: q || undefined, pendentes, orcamentoId: orcamento }),
    criar ? listarOrcamentos() : [], criar ? listaFornecedoresAtivos() : [], criar ? listarFamilias("ativos") : [],
  ]);
  const abertos = orcamentos.filter((o) => o.estado !== "adjudicado" && o.estado !== "perdido");
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Propostas Fornecedores" />
      {criar && (
        <details className="cartao" open={!!orcamento}>
          <summary className="cursor-pointer font-semibold">Registar pedido de proposta</summary>
          <div className="mt-3">
            <FormAcao acao={pedirProposta} botao="Registar pedido" limpar className="grid gap-3 sm:grid-cols-4">
              <Escolha nome="fornecedor_id" rotulo="Fornecedor *" vazio="Escolher…" opcoes={opcoesNome(fornecedores)} required />
              <Escolha nome="orcamento_id" rotulo="Para que orçamento *" valor={abertos.some((o) => o.id === orcamento) ? orcamento : ""} vazio="Escolher…"
                opcoes={abertos.map((o) => ({ v: o.id, r: `${o.numero} · ${o.nome}` }))} required />
              <Escolha nome="familia_codigo" rotulo="Família" vazio="—" opcoes={familias.map((f) => ({ v: f.codigo, r: `${f.codigo} · ${f.nome}` }))} />
              <Campo nome="data_pedido" rotulo="Data do pedido *" type="date" valor={hojePt()} required />
            </FormAcao>
          </div>
        </details>
      )}
      <form className="cartao flex flex-wrap items-center gap-3">
        <input name="q" defaultValue={q} placeholder="Fornecedor ou orçamento" aria-label="Procurar" className="campo max-w-sm" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="pendentes" value="1" defaultChecked={pendentes} /> Só por receber</label>
        <button className="btn">Filtrar</button><Link href="/propostas" className="btn-sec">Limpar</Link>
      </form>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Fornecedor</th><th>Data do pedido</th><th>Data de receção</th><th>Orçamento</th><th>Família</th><th className="text-right">Valor</th><th /></tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className="align-top hover:bg-brand-tint/40">
                <td className="font-medium">{p.fornecedor} {p.adjudicada && <Pilula cor="ok">Adjudicada</Pilula>}</td>
                <td className="whitespace-nowrap text-xs">{dataPt(p.data_pedido)}</td>
                <td className="whitespace-nowrap text-xs">{p.data_rececao ? dataPt(p.data_rececao) : <Pilula cor="aviso">Por receber</Pilula>}</td>
                <td>
                  {p.orcamento_id ? <Link href={`/orcamentos/${p.orcamento_id}`} className="text-brand-ink hover:underline"><span className="font-mono">{p.orcamento}</span> · {p.orcamento_nome}</Link> : "—"}
                  {p.obra && <div className="text-xs text-muted">Obra {p.obra}</div>}
                </td>
                <td className="text-xs">{p.familia ?? "—"}</td>
                <td className="text-right tabular-nums">{euro(p.total)}</td>
                <td className="min-w-40 text-sm">
                  {p.link && <a href={p.link} target="_blank" rel="noopener noreferrer" className="mr-2 text-brand-ink hover:underline">Abrir</a>}
                  {p.mapa_id ? verMapas && <Link href={`/mapas/${p.mapa_id}`} className="text-brand-ink hover:underline">Ver mapa</Link> : editar && (
                    <details>
                      <summary className="cursor-pointer text-brand-ink">{p.data_rececao ? "Alterar" : "Registar receção"}</summary>
                      <FormAcao acao={receberProposta} botao="Guardar" className="mt-2 grid gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <Campo nome="data_rececao" id={`r-${p.id}`} rotulo="Data de receção" type="date" valor={p.data_rececao ?? hojePt()} />
                        <Campo nome="valor" id={`v-${p.id}`} rotulo="Valor (€)" valor={p.total} inputMode="decimal" />
                        <Campo nome="link" id={`l-${p.id}`} rotulo="Link da proposta" type="url" valor={p.link} />
                        <Campo nome="notas" id={`n-${p.id}`} rotulo="Notas" valor={p.notas} />
                      </FormAcao>
                    </details>
                  )}
                </td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={7} className="text-sm text-muted">Nenhum pedido de proposta encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
