import type { Auto } from "@/lib/dados/financeiro";
import { TIPOS_AUTO } from "@/lib/financeiro";
import { euro } from "@/lib/compras";
import { Campo, Escolha, opcoesDe, opcoesObra } from "./Campos";

/** Dados do auto. Com quantidades medidas, o valor enviado é a soma das linhas e a obra e o tipo já não mudam. `faturas`: id da lista de números. */
export function CamposAuto({ a, obras, mes, obra, faturas }: { a?: Auto; obras: { id: string; codigo: string; nome: string }[]; mes: string; obra?: string; faturas: string }) {
  const p = a?.id ?? "novo", medido = !!a?.n_linhas;
  return (
    <>
      {a && <input type="hidden" name="id" value={a.id} />}
      {medido ? <><input type="hidden" name="obra_id" value={a.obra_id} /><input type="hidden" name="tipo" value={a.tipo} /></> : (
        <>
          <Escolha nome="obra_id" id={`o-${p}`} rotulo="Obra *" valor={a?.obra_id ?? obra} vazio="Escolher…" opcoes={opcoesObra(obras)} required />
          <Escolha nome="tipo" id={`ti-${p}`} rotulo="Tipo" valor={a?.tipo ?? "contratual"} opcoes={opcoesDe(TIPOS_AUTO)} />
        </>
      )}
      <Campo nome="numero" id={`n-${p}`} rotulo="Auto n.º *" type="number" min={1} max={999} valor={a?.numero} required />
      <Campo nome="mes" id={`m-${p}`} rotulo="Mês *" type="month" valor={a?.mes ?? mes} placeholder="AAAA-MM" required />
      {medido ? <div><span className="rotulo">Valor enviado</span><p className="py-2 tabular-nums">{euro(a.valor_enviado)}</p></div>
        : <Campo nome="valor_enviado" id={`e-${p}`} rotulo="Valor enviado (€)" valor={a?.valor_enviado} inputMode="decimal" placeholder={a ? undefined : "Vazio para medir por artigos"} />}
      <Campo nome="data_envio" id={`de-${p}`} rotulo="Data de envio" type="date" valor={a?.data_envio} />
      <Campo nome="valor_aprovado" id={`a-${p}`} rotulo="Valor aprovado (€)" valor={a?.valor_aprovado} inputMode="decimal" />
      <Campo nome="data_aprovacao" id={`da-${p}`} rotulo="Data de aprovação" type="date" valor={a?.data_aprovacao} />
      <Campo nome="n_fatura" id={`f-${p}`} rotulo="N.º da fatura" valor={a?.n_fatura} maxLength={50} list={faturas} />
      <Campo nome="notas" id={`t-${p}`} rotulo="Notas" valor={a?.notas} maxLength={1000} largo />
    </>
  );
}
