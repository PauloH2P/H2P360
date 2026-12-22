import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarOrcamentos } from "@/lib/dados/comercial";
import { ESTADOS_ORCAMENTO, nomeVersao } from "@/lib/fluxo";
import { euro } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Pilula, lerTexto } from "@/components/Campos";
import { CORES_ORCAMENTO } from "@/components/Orcamento";

/** COMERCIAL > Orçamentos: número, quem pediu, empreitada, data do pedido, versão, valor e data de envio. */
export default async function OrcamentosPage({ searchParams }: PageProps<"/orcamentos">) {
  const s = await exigir("comercial", "ver");
  const sp = await searchParams;
  const q = lerTexto(sp.q);
  const estado = typeof sp.estado === "string" && sp.estado in ESTADOS_ORCAMENTO ? sp.estado : "";
  const lista = await listarOrcamentos({ q: q || undefined, estado: estado || undefined });
  const total = lista.reduce((t, o) => t + (o.valor ?? 0), 0);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Orçamentos">{podeTodos(s, "comercial", "criar") && <Link href="/orcamentos/novo" className="btn">+ Novo orçamento</Link>}</Cabecalho>
      <form className="cartao grid gap-3 sm:grid-cols-4">
        <input name="q" defaultValue={q} placeholder="Número, empreitada ou cliente" aria-label="Procurar" className="campo sm:col-span-2" />
        <select name="estado" defaultValue={estado} className="campo" aria-label="Estado">
          <option value="">Todos os estados</option>
          {Object.entries(ESTADOS_ORCAMENTO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select>
        <div className="flex gap-2"><button className="btn">Filtrar</button><Link href="/orcamentos" className="btn-sec">Limpar</Link></div>
      </form>
      <p className="text-sm text-muted">{lista.length} orçamentos · {euro(total)}</p>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>N.º</th><th>Quem pediu</th><th>Empreitada</th><th>Data do pedido</th><th>Versão</th><th className="text-right">Valor</th><th>Data de envio</th><th>Estado</th></tr></thead>
          <tbody>
            {lista.map((o) => (
              <tr key={o.id} className="hover:bg-brand-tint/40">
                <td><Link href={`/orcamentos/${o.id}`} className="font-mono font-semibold text-brand-ink hover:underline">{o.numero}</Link></td>
                <td>{o.cliente}{o.pedido_por && <div className="text-xs text-muted">{o.pedido_por}</div>}</td>
                <td>{o.nome}{o.obra_id && <div className="text-xs"><Link href={`/obras/${o.obra_id}`} className="text-brand-ink hover:underline">Obra {o.obra_codigo}</Link></div>}</td>
                <td className="whitespace-nowrap text-xs">{dataPt(o.data_pedido)}</td>
                <td className="text-xs">{o.versao === null ? "—" : nomeVersao(o.versao)}</td>
                <td className="text-right tabular-nums">{euro(o.valor)}</td>
                <td className="whitespace-nowrap text-xs">{o.data_envio ? dataPt(o.data_envio) : "por enviar"}</td>
                <td><Pilula cor={CORES_ORCAMENTO[o.estado] ?? "neutro"}>{ESTADOS_ORCAMENTO[o.estado as keyof typeof ESTADOS_ORCAMENTO]}</Pilula></td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={8} className="text-sm text-muted">Nenhum orçamento encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
