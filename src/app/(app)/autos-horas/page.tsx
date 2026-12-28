import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { mesDoAuto } from "@/lib/autos-horas";
import { listarAutos } from "@/lib/dados/autos-horas";
import { listaObras } from "@/lib/dados/compras";
import { empresasParaEscolher } from "@/lib/dados/empresas";
import { euro, horasPt } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Pilula, hojePt, lerId } from "@/components/Campos";

/** PRODUÇÃO > Autos de Subempreiteiros: um auto de horas por obra, mês e subempreiteiro. */
export default async function AutosHorasPage({ searchParams }: PageProps<"/autos-horas">) {
  const s = await exigir("autos_horas", "ver");
  const sp = await searchParams;
  const obra = lerId(sp.obra), empresa = lerId(sp.empresa);
  const esteAno = Number(hojePt().slice(0, 4));
  const ano = typeof sp.ano === "string" && /^20\d\d$/.test(sp.ano) ? sp.ano : undefined;
  const [autos, obras, empresas] = await Promise.all([listarAutos({ obraId: obra, empresaId: empresa, ano }), listaObras(), empresasParaEscolher("sub")]);
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Autos de Subempreiteiros">{podeTodos(s, "autos_horas", "criar") && <Link href="/autos-horas/novo" className="btn">+ Novo auto</Link>}</Cabecalho>
      <form className="cartao grid gap-3 sm:grid-cols-4">
        <select name="obra" defaultValue={obra ?? ""} className="campo" aria-label="Obra"><option value="">Todas as obras</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}</select>
        <select name="empresa" defaultValue={empresa ?? ""} className="campo" aria-label="Subempreiteiro"><option value="">Todos os subempreiteiros</option>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select>
        <select name="ano" defaultValue={ano ?? ""} className="campo" aria-label="Ano"><option value="">Todos os anos</option>{[0, 1, 2, 3].map((i) => <option key={i} value={esteAno - i}>{esteAno - i}</option>)}</select>
        <div className="flex gap-2"><button className="btn">Filtrar</button><Link href="/autos-horas" className="btn-sec">Limpar</Link></div>
      </form>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Mês</th><th>Obra</th><th>Subempreiteiro</th><th>Período</th><th className="text-right">Funcionários</th><th className="text-right">Horas</th><th className="text-right">Valor</th><th>Estado</th></tr></thead>
          <tbody>
            {autos.map((a) => (
              <tr key={a.id} className="hover:bg-brand-tint/40">
                <td><Link href={`/autos-horas/${a.id}`} className="font-semibold text-brand-ink hover:underline">{mesDoAuto(a.inicio, a.fim).split("-").reverse().join("/")}</Link></td>
                <td><span className="font-mono">{a.obra}</span> · {a.obra_nome}</td><td>{a.empresa}</td>
                <td className="whitespace-nowrap text-xs">{dataPt(a.inicio)} a {dataPt(a.fim)}</td>
                <td className="text-right tabular-nums">{a.n_funcionarios}</td><td className="text-right tabular-nums">{horasPt(a.horas)}</td><td className="text-right tabular-nums">{euro(a.valor)}</td>
                <td>{a.validado_em ? <Pilula cor="ok">Validado</Pilula> : <Pilula cor="aviso">Por validar</Pilula>}</td>
              </tr>
            ))}
            {!autos.length && <tr><td colSpan={8} className="text-sm text-muted">Nenhum auto encontrado.</td></tr>}
          </tbody>
          {autos.length > 0 && <tfoot><tr className="font-semibold"><td colSpan={5}>Total</td><td className="text-right tabular-nums">{horasPt(autos.reduce((t, a) => t + a.horas, 0))}</td><td className="text-right tabular-nums">{euro(autos.reduce((t, a) => t + a.valor, 0))}</td><td /></tr></tfoot>}
        </table>
      </div>
    </div>
  );
}
