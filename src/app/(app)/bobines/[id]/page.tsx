import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { movimentosBobine, obrasParaBobines, obterBobine, podeNaBobine } from "@/lib/dados/bobines";
import { listaFornecedoresAtivos } from "@/lib/dados/docs";
import { MOVIMENTOS_BOBINE, TIPOS_DOC_BOBINE } from "@/lib/fluxo";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Campo, Escolha, Pilula, hojePt, opcoesObra } from "@/components/Campos";
import { CamposBobine } from "@/components/CamposBobine";
import { FormAcao } from "@/components/FormAcao";
import { devolverBobine, guardarBobine, transferirBobine } from "../../fluxo-acoes";

export default async function BobinePage({ params }: PageProps<"/bobines/[id]">) {
  const { id } = await params;
  const s = await exigir("bobines", "ver", "proprio");
  const b = await obterBobine(s, id);
  if (!b) notFound();
  const editar = podeNaBobine(s, b, "editar");
  const [movs, obras, ativos] = await Promise.all([movimentosBobine(id), editar ? obrasParaBobines(s) : [], editar ? listaFornecedoresAtivos() : []]);
  const fornecedores = ativos.some((f) => f.id === b.fornecedor_id) ? ativos : [{ id: b.fornecedor_id, nome: b.fornecedor }, ...ativos];
  const info: [string, string][] = [
    ["Fornecedor", b.fornecedor], ["Obra", b.obra ? `${b.obra} · ${b.obra_nome}` : "Armazém"], ["Data de entrada", dataPt(b.data_entrada)], ["Data de saída", dataPt(b.data_saida)],
    ["Documento de entrada", b.doc_numero ? `${b.doc_tipo ? TIPOS_DOC_BOBINE[b.doc_tipo as keyof typeof TIPOS_DOC_BOBINE] : ""} ${b.doc_numero}` : "—"], ["Guia de saída", b.doc_saida ?? "—"], ["Dias connosco", String(b.dias)], ["Notas", b.notas ?? "—"],
  ];
  return (
    <div className="space-y-4">
      <Cabecalho titulo={<>Bobine <span className="font-mono">{b.matricula}</span></>} voltar={<Link href="/bobines" className="text-sm text-brand-ink hover:underline">← Controlo de Bobines</Link>}>
        {b.data_saida ? <Pilula cor="ok">Devolvida</Pilula> : <Pilula cor="aviso">Por devolver</Pilula>}
      </Cabecalho>
      {b.descricao && <p className="text-muted">{b.descricao}</p>}
      <div className="cartao"><dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">{info.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}</dl></div>
      {editar && !b.data_saida && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="cartao space-y-3">
            <h2 className="font-semibold">Passar para outra obra</h2>
            <FormAcao acao={transferirBobine} botao="Transferir" className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="id" value={id} />
              <Escolha nome="para" rotulo="Destino" vazio={podeTodos(s, "bobines", "editar") || b.obra_id ? "Armazém" : undefined} opcoes={opcoesObra(obras.filter((o) => o.id !== b.obra_id))} />
              <Campo nome="data" rotulo="Data *" type="date" valor={hojePt()} required />
              <Campo nome="notas" id="notas_mov" rotulo="Notas" maxLength={500} largo />
            </FormAcao>
          </section>
          <section className="cartao space-y-3">
            <h2 className="font-semibold">Devolver ao fornecedor</h2>
            <FormAcao acao={devolverBobine} botao="Registar devolução" className="grid gap-3 sm:grid-cols-2" confirmar={`A bobine sai para ${b.fornecedor}.`}>
              <input type="hidden" name="id" value={id} />
              <Campo nome="data" id="data_saida" rotulo="Data de saída *" type="date" valor={hojePt()} required />
              <Campo nome="doc_saida" rotulo="N.º guia de saída" maxLength={50} />
            </FormAcao>
          </section>
        </div>
      )}
      <section className="cartao">
        <h2 className="mb-3 font-semibold">Histórico</h2>
        <ol className="space-y-2 text-sm">
          {movs.map((m) => (
            <li key={m.id} className="border-l-2 border-line pl-3">
              <strong>{MOVIMENTOS_BOBINE[m.tipo] ?? m.tipo}</strong> {m.tipo === "transferencia" ? `${m.de ?? "Armazém"} para ${m.para ?? "Armazém"}` : m.tipo === "entrada" ? `em ${m.para ?? "Armazém"}` : ""}
              <div className="text-xs text-muted">{dataPt(m.data)} · {m.autor ?? "—"}{m.notas && ` · ${m.notas}`}</div>
            </li>
          ))}
        </ol>
      </section>
      {editar && (
        <details className="cartao"><summary className="cursor-pointer font-semibold">Editar bobine</summary>
          <div className="mt-3"><FormAcao acao={guardarBobine} botao="Guardar bobine"><input type="hidden" name="id" value={id} /><CamposBobine b={b} fornecedores={fornecedores} /></FormAcao></div>
        </details>
      )}
    </div>
  );
}
