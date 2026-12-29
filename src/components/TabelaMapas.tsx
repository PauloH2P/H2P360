import Link from "next/link";
import type { Mapa } from "@/lib/dados/mapas";
import { TIPOS_MAPA, diferenca } from "@/lib/fluxo";
import { euro } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { eliminarMapaLista } from "@/app/(app)/fluxo-acoes";
import { Pilula } from "./Campos";
import { FormAcao } from "./FormAcao";

const Dif = ({ v }: { v: number | null }) => v === null ? <>—</> : <span className={v < 0 ? "text-negative" : "text-positive"}>{euro(v)}</span>;
/** Linhas do antigo ficheiro COMPRAS: não têm mapa para abrir. */
const historico = (m: Mapa & { anulado?: boolean }) => m.anulado !== undefined;
const nomeFamilia = (m: Mapa) => (m.familia_nome === m.familia ? m.familia : `${m.familia} · ${m.familia_nome}`);
const somar = (l: Mapa[], f: (m: Mapa) => number) => l.reduce((t, m) => t + f(m), 0);

/** Uma linha por mapa. `compras`: colunas do ficheiro COMPRAS (compra, fornecedor, data e diferenças). `eliminar`: botão nos mapas sem propostas recebidas. */
export function TabelaMapas({ mapas, compras, eliminar }: { mapas: (Mapa & { anulado?: boolean })[]; compras?: boolean; eliminar?: boolean }) {
  const validos = mapas.filter((m) => !m.anulado);
  const adj = validos.filter((m) => m.compra !== null);
  return (
    <div className="cartao overflow-x-auto p-0">
      <table className="tabela">
        <thead>
          <tr>
            <th>Obra</th><th>Especialidade</th><th className="text-right">Venda</th><th className="text-right">Seco</th><th className="text-right">Objetivo</th>
            {compras ? <><th className="text-right">Compra</th><th>Data</th><th>Fornecedor</th><th className="text-right">Dif. seco</th><th className="text-right">Dif. objetivo</th></> : <><th className="text-right">Adjudicado</th><th>Propostas</th><th>Estado</th>{eliminar && <th><span className="sr-only">Eliminar</span></th>}</>}
          </tr>
        </thead>
        <tbody>
          {mapas.map((m) => (
            <tr key={m.id} className={`hover:bg-brand-tint/40 ${m.anulado ? "text-muted line-through" : ""}`}>
              <td><span className="font-mono">{m.obra}</span><div className="max-w-48 truncate text-xs text-muted">{m.obra_nome}</div></td>
              <td>{historico(m) ? <span className="font-medium">{nomeFamilia(m)}</span> : <Link href={`/mapas/${m.id}`} className="font-medium text-brand-ink hover:underline">{nomeFamilia(m)}</Link>}<div className="text-xs text-muted">{TIPOS_MAPA[m.tipo]}{historico(m) && " · histórico"}</div></td>
              <td className="text-right tabular-nums">{euro(m.venda)}</td><td className="text-right tabular-nums">{euro(m.seco)}</td><td className="text-right tabular-nums">{euro(m.objetivo)}</td>
              {compras ? (
                <>
                  <td className="text-right font-semibold tabular-nums">{euro(m.compra)}</td><td className="whitespace-nowrap text-xs">{dataPt(m.data_adjudicacao)}</td>
                  <td>{m.fornecedor ?? <span className="text-muted">{m.compra === null ? "por adjudicar" : "sem fornecedor"}</span>}{m.observacoes && <div className="max-w-48 truncate text-xs text-muted" title={m.observacoes}>{m.observacoes}</div>}</td>
                  <td className="text-right tabular-nums"><Dif v={diferenca(m.seco, m.compra)} /></td><td className="text-right tabular-nums"><Dif v={diferenca(m.objetivo, m.compra)} /></td>
                </>
              ) : (
                <>
                  <td className="text-right font-semibold tabular-nums">{euro(m.compra)}</td><td className="text-xs">{m.n_recebidas} de {m.n_propostas}</td>
                  <td>{m.proposta_id ? <Pilula cor="ok">{m.fornecedor}</Pilula> : <Pilula cor={m.n_recebidas ? "aviso" : "neutro"}>{m.n_recebidas ? "Por adjudicar" : m.n_propostas ? "À espera de propostas" : "Por consultar"}</Pilula>}</td>
                  {eliminar && (
                    <td>
                      {!m.proposta_id && !m.n_recebidas && (
                        <FormAcao acao={eliminarMapaLista} botao="Eliminar" sec className="" confirmar="Apaga o mapa e as suas linhas."><input type="hidden" name="id" value={m.id} /></FormAcao>
                      )}
                    </td>
                  )}
                </>
              )}
            </tr>
          ))}
          {!mapas.length && <tr><td colSpan={compras ? 10 : eliminar ? 9 : 8} className="text-sm text-muted">Nenhum mapa comparativo encontrado.</td></tr>}
        </tbody>
        {mapas.length > 0 && (
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={2}>Total ({validos.length})</td>
              <td className="text-right tabular-nums">{euro(somar(validos, (m) => m.venda))}</td><td className="text-right tabular-nums">{euro(somar(validos, (m) => m.seco))}</td><td className="text-right tabular-nums">{euro(somar(validos, (m) => m.objetivo))}</td>
              {compras ? (
                <>
                  <td className="text-right tabular-nums">{euro(somar(adj, (m) => m.compra!))}</td><td colSpan={2} className="text-xs font-normal">{adj.length} adjudicados</td>
                  <td className="text-right tabular-nums"><Dif v={somar(adj, (m) => diferenca(m.seco, m.compra)!)} /></td><td className="text-right tabular-nums"><Dif v={somar(adj, (m) => diferenca(m.objetivo, m.compra)!)} /></td>
                </>
              ) : <><td className="text-right tabular-nums">{adj.length ? euro(somar(adj, (m) => m.compra!)) : "—"}</td><td colSpan={eliminar ? 3 : 2} className="text-xs font-normal">{adj.length} adjudicados</td></>}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
