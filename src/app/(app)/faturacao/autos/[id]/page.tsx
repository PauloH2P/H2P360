import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { linhasAuto, listarFaturasVenda, obterAuto } from "@/lib/dados/financeiro";
import { listaObras } from "@/lib/dados/compras";
import { euro } from "@/lib/compras";
import { TIPOS_AUTO } from "@/lib/financeiro";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Pilula } from "@/components/Campos";
import { CamposAuto } from "@/components/CamposAuto";
import { MESES } from "@/components/Financeiro";
import { FormAcao } from "@/components/FormAcao";
import { GrelhaAuto } from "@/components/GrelhaAuto";
import { apagarAuto, guardarAuto } from "../../../financeiro-acoes";

/** Auto de medição: quantidades do mês por artigo do contrato, acumulado e saldo. */
export default async function AutoPage({ params }: PageProps<"/faturacao/autos/[id]">) {
  const s = await exigir("autos", "ver");
  const a = await obterAuto((await params).id);
  if (!a) notFound();
  const [linhas, obras, faturas] = await Promise.all([linhasAuto(a), listaObras(), listarFaturasVenda({ obraId: a.obra_id })]);
  const editar = podeTodos(s, "autos", "editar"), aprovado = a.valor_aprovado !== null;
  return (
    <div className="space-y-4">
      <Cabecalho voltar={<Link href={`/faturacao?ver=autos&ano=${a.mes.slice(0, 4)}&obra=${a.obra_id}`} className="text-sm text-brand-ink hover:underline">← Autos de {a.obra}</Link>}
        titulo={`Auto n.º ${a.numero}${a.tipo === "contratual" ? "" : ` · ${TIPOS_AUTO[a.tipo]}`}`}>
        <Link href={`/faturacao/contrato/${a.obra_id}?tipo=${a.tipo}`} className="btn-sec">Artigos do contrato</Link>
        {a.n_linhas > 0 && <Link href={`/faturacao/autos/${a.id}/imprimir`} className="btn">PDF para o cliente</Link>}
      </Cabecalho>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span><span className="font-mono">{a.obra}</span> · {a.obra_nome} · {MESES[Number(a.mes.slice(5)) - 1]} de {a.mes.slice(0, 4)}</span>
        {a.data_envio && <span className="text-muted">Enviado a {dataPt(a.data_envio)}</span>}
        {aprovado ? <Pilula cor="ok">Aprovado: {euro(a.valor_aprovado!)}</Pilula> : <Pilula cor="aviso">Por aprovar</Pilula>}
        {a.n_fatura ? <Pilula cor="ok">{a.n_fatura}</Pilula> : aprovado && <Pilula cor="aviso">Sem fatura</Pilula>}
      </p>
      {editar && (
        <details className="cartao"><summary className="cursor-pointer font-semibold">Envio, aprovação e fatura</summary>
          <datalist id="n-faturas">{faturas.filter((f) => !f.anulada).map((f) => <option key={f.id} value={f.numero}>{euro(f.total_liquido)}</option>)}</datalist>
          <div className="mt-3 space-y-3">
            <FormAcao acao={guardarAuto} botao="Guardar auto" className="grid gap-3 sm:grid-cols-4"><CamposAuto a={a} obras={obras} mes={a.mes} faturas="n-faturas" /></FormAcao>
            {podeTodos(s, "autos", "anular") && <FormAcao acao={apagarAuto} botao="Apagar auto" sec confirmar="O auto e as quantidades medidas são apagados."><input type="hidden" name="id" value={a.id} /><input type="hidden" name="voltar" value="1" /></FormAcao>}
          </div>
        </details>
      )}
      {linhas.length ? (
        <>
          {aprovado && editar && <p className="text-sm text-muted">O auto está aprovado, por isso as quantidades estão fechadas. Para as mudar, apague primeiro o valor e a data de aprovação.</p>}
          {!a.n_linhas && a.valor_enviado > 0 && <p className="text-sm text-warning">Este auto tem só o valor total de {euro(a.valor_enviado)}. Ao guardar quantidades, o valor passa a ser a soma dos artigos.</p>}
          <GrelhaAuto id={a.id} linhas={[...linhas]} editar={editar && !aprovado} />
        </>
      ) : (
        <p className="cartao text-sm">Esta obra ainda não tem artigos do contrato para medir. <Link href={`/faturacao/contrato/${a.obra_id}?tipo=${a.tipo}`} className="text-brand-ink hover:underline">Importar ou criar os artigos</Link>.</p>
      )}
    </div>
  );
}
