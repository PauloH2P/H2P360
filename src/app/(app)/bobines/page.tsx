import Link from "next/link";
import { exigir } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { listarBobines } from "@/lib/dados/bobines";
import { listaFornecedoresAtivos } from "@/lib/dados/docs";
import { listaObras } from "@/lib/dados/compras";
import { TIPOS_DOC_BOBINE } from "@/lib/fluxo";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Pilula, lerId, lerTexto } from "@/components/Campos";

const ESTADOS = { em_obra: "Por devolver", devolvidas: "Devolvidas", todas: "Todas" } as const;

/** PRODUÇÃO > Controlo de Bobines: em que obra está cada bobine e a que fornecedor pertence. */
export default async function BobinesPage({ searchParams }: PageProps<"/bobines">) {
  const s = await exigir("bobines", "ver", "proprio");
  const todos = podeTodos(s, "bobines", "ver");
  const sp = await searchParams;
  const q = lerTexto(sp.q);
  const obra = lerId(sp.obra);
  const fornecedor = lerId(sp.fornecedor);
  const estado = typeof sp.estado === "string" && sp.estado in ESTADOS ? sp.estado : "em_obra";
  const [lista, obras, fornecedores] = await Promise.all([
    listarBobines(s, { q: q || undefined, obraId: obra, fornecedorId: fornecedor, estado }), todos ? listaObras() : [], todos ? listaFornecedoresAtivos() : [],
  ]);
  return (
    <div className="space-y-4">
      <Cabecalho titulo={todos ? "Controlo de Bobines" : "Bobines das minhas obras"}>{pode(s, "bobines", "criar", s.colaborador.id) && <Link href="/bobines/nova" className="btn">+ Nova bobine</Link>}</Cabecalho>
      <form className="cartao grid gap-3 sm:grid-cols-5">
        <input name="q" defaultValue={q} placeholder="Matrícula, descrição ou n.º guia" aria-label="Procurar" className="campo" />
        {todos && (
          <>
            <select name="obra" defaultValue={obra ?? ""} className="campo" aria-label="Obra"><option value="">Todas as obras</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}</select>
            <select name="fornecedor" defaultValue={fornecedor ?? ""} className="campo" aria-label="Fornecedor"><option value="">Todos os fornecedores</option>{fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select>
          </>
        )}
        <select name="estado" defaultValue={estado} className="campo" aria-label="Estado">{Object.entries(ESTADOS).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select>
        <div className="flex gap-2"><button className="btn">Filtrar</button><Link href="/bobines" className="btn-sec">Limpar</Link></div>
      </form>
      <p className="text-sm text-muted">{lista.length} {lista.length === 1 ? "bobine" : "bobines"}</p>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Matrícula</th><th>Fornecedor</th><th>Obra</th><th>Data de entrada</th><th>Data de saída</th><th>Guia / fatura</th><th className="text-right">Dias</th></tr></thead>
          <tbody>
            {lista.map((b) => (
              <tr key={b.id} className="hover:bg-brand-tint/40">
                <td><Link href={`/bobines/${b.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{b.matricula}</Link>{b.descricao && <div className="text-xs text-muted">{b.descricao}</div>}</td>
                <td>{b.fornecedor}</td>
                <td>{b.obra ? <><span className="font-mono">{b.obra}</span> · {b.obra_nome}</> : <span className="text-muted">Armazém</span>}</td>
                <td className="whitespace-nowrap text-xs">{dataPt(b.data_entrada)}</td>
                <td className="whitespace-nowrap text-xs">{b.data_saida ? dataPt(b.data_saida) : <Pilula cor="aviso">Por devolver</Pilula>}</td>
                <td className="text-xs">{b.doc_numero ? `${b.doc_tipo ? TIPOS_DOC_BOBINE[b.doc_tipo as keyof typeof TIPOS_DOC_BOBINE] : "Documento"} ${b.doc_numero}` : "—"}{b.doc_saida && <div className="text-muted">Saída: {b.doc_saida}</div>}</td>
                <td className="text-right tabular-nums">{b.dias}</td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={7} className="text-sm text-muted">Nenhuma bobine encontrada.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
