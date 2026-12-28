import type { TrabalhoMais } from "@/lib/dados/trabalhos-mais";
import { ESTADOS_TM, euro } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { apagarTrabalhoMais, guardarTrabalhoMais } from "@/app/(app)/acoes-obras";
import { Campo, Escolha, Pilula, hojePt, opcoesDe } from "./Campos";
import { FormAcao } from "./FormAcao";

const COR = { por_aprovar: "aviso", aprovado: "ok", recusado: "mau" } as const;

function Campos({ obraId, t }: { obraId: string; t?: TrabalhoMais }) {
  const k = t?.id ?? "novo";
  return (
    <>
      <input type="hidden" name="obra_id" value={obraId} />{t && <input type="hidden" name="id" value={t.id} />}
      <Campo nome="descricao" id={`tm-descricao-${k}`} rotulo="Descrição *" valor={t?.descricao} maxLength={1000} required largo />
      <Campo nome="valor" id={`tm-valor-${k}`} rotulo="Valor (€) *" valor={t?.valor} inputMode="decimal" required />
      <Campo nome="data" id={`tm-data-${k}`} rotulo="Data *" type="date" valor={t?.data ?? hojePt()} required />
      <Escolha nome="estado" id={`tm-estado-${k}`} rotulo="Estado" valor={t?.estado ?? "por_aprovar"} opcoes={opcoesDe(ESTADOS_TM)} />
      <Campo nome="data_aprovacao" id={`tm-aprovacao-${k}`} rotulo="Data de aprovação" type="date" valor={t?.data_aprovacao} />
      <Campo nome="notas" id={`tm-notas-${k}`} rotulo="Notas" valor={t?.notas} maxLength={2000} largo />
    </>
  );
}

/** Trabalhos a mais da obra. Os aprovados somam-se ao valor adjudicado; um valor negativo é um trabalho a menos. */
export function TrabalhosMais({ obraId, lista, editar }: { obraId: string; lista: TrabalhoMais[]; editar: boolean }) {
  const soma = (e: string) => lista.filter((t) => t.estado === e).reduce((s, t) => s + t.valor, 0);
  return (
    <div className="cartao space-y-3">
      <h2 className="font-semibold">Trabalhos a mais</h2>
      {!lista.length ? <p className="text-sm text-muted">Sem trabalhos a mais nesta obra.</p> : (
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>N.º</th><th>Data</th><th>Descrição</th><th className="text-right">Valor</th><th>Estado</th></tr></thead>
            <tbody>
              {lista.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap font-mono text-xs">TM {t.numero}</td><td className="whitespace-nowrap text-xs">{dataPt(t.data)}</td>
                  <td className="min-w-56">
                    {t.descricao}{t.notas && <div className="text-xs text-muted">{t.notas}</div>}
                    {editar && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-brand-ink">Editar</summary>
                        <div className="mt-2 space-y-3">
                          <FormAcao acao={guardarTrabalhoMais} botao="Guardar"><Campos obraId={obraId} t={t} /></FormAcao>
                          <FormAcao acao={apagarTrabalhoMais} botao="Apagar" sec confirmar="Apaga este trabalho a mais."><input type="hidden" name="obra_id" value={obraId} /><input type="hidden" name="id" value={t.id} /></FormAcao>
                        </div>
                      </details>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-right tabular-nums">{euro(t.valor)}</td>
                  <td><Pilula cor={COR[t.estado as keyof typeof COR]}>{ESTADOS_TM[t.estado as keyof typeof ESTADOS_TM]}</Pilula>{t.data_aprovacao && <div className="text-xs text-muted">{dataPt(t.data_aprovacao)}</div>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-semibold"><td colSpan={3}>Aprovados</td><td className="text-right tabular-nums">{euro(soma("aprovado"))}</td><td className="text-xs font-normal">por aprovar {euro(soma("por_aprovar"))}</td></tr></tfoot>
          </table>
        </div>
      )}
      {editar && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-brand-ink">+ Acrescentar trabalho a mais</summary>
          <div className="mt-3"><FormAcao acao={guardarTrabalhoMais} botao="Acrescentar" limpar><Campos obraId={obraId} /></FormAcao></div>
          <p className="mt-2 text-xs text-muted">Só os aprovados somam ao valor adjudicado. Para trabalhos a menos, use um valor negativo.</p>
        </details>
      )}
    </div>
  );
}
