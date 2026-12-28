import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeNaObra } from "@/lib/dados/obras";
import { empresasDistribuicao, listarAlocacoes, obrasDistribuicao, pessoasDistribuicao } from "@/lib/dados/distribuicao";
import { eFimDeSemana, maisDias, segundaDe, semanasDesde } from "@/lib/distribuicao";
import { hojePt } from "@/components/Campos";
import { GrelhaDistribuicao } from "@/components/GrelhaDistribuicao";

/** PRODUÇÃO > Funcionários por Obra: quem está previsto em cada obra, dia a dia, por semana. */
export default async function DistribuicaoPage({ searchParams }: PageProps<"/distribuicao">) {
  const s = await exigir("distribuicao", "ver");
  const sp = await searchParams;
  const hoje = hojePt();
  const pedida = typeof sp.de === "string" && /^20\d{2}-\d{2}-\d{2}$/.test(sp.de) && !Number.isNaN(Date.parse(sp.de)) ? sp.de : hoje;
  const de = segundaDe(pedida);
  const n = sp.semanas === "1" ? 1 : sp.semanas === "4" ? 4 : 2;
  const ate = maisDias(de, n * 7 - 1);
  const [alocacoes, obras, pessoas, empresas] = await Promise.all([listarAlocacoes(de, ate), obrasDistribuicao(de, ate), pessoasDistribuicao(de, ate), empresasDistribuicao(de, ate)]);
  // O fim de semana só ocupa espaço quando é pedido, ou quando já lá está alguém.
  const temFds = alocacoes.some((a) => eFimDeSemana(a.data));
  const fds = sp.fds === "1" || temFds;
  const url = (o: { de?: string; semanas?: number; fds?: boolean }) =>
    `/distribuicao?de=${o.de ?? de}&semanas=${o.semanas ?? n}${(o.fds ?? sp.fds === "1") ? "&fds=1" : ""}`;

  return (
    <div className="space-y-4" data-largo>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Funcionários por Obra</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link href={url({ de: maisDias(de, -7) })} className="btn-sec" aria-label="Semana anterior">‹</Link>
          <Link href={url({ de: segundaDe(hoje) })} className="btn-sec">Esta semana</Link>
          <Link href={url({ de: maisDias(de, 7) })} className="btn-sec" aria-label="Semana seguinte">›</Link>
          <span className="ml-2 flex overflow-hidden rounded-md border border-line-strong">
            {[1, 2, 4].map((x) => (
              <Link key={x} href={url({ semanas: x })} aria-current={x === n ? "true" : undefined}
                    className={`px-3 py-2 ${x === n ? "bg-brand font-semibold" : "bg-surface-200 hover:bg-surface-100"}`}>{x} sem.</Link>
            ))}
          </span>
          {!temFds && <Link href={url({ fds: !fds })} className="btn-sec">{fds ? "Esconder fim de semana" : "Mostrar fim de semana"}</Link>}
        </div>
      </div>
      <GrelhaDistribuicao key={`${de}-${n}`} semanas={semanasDesde(de, n, fds)} hoje={hoje} alocacoes={[...alocacoes]} pessoas={[...pessoas]} empresas={[...empresas]}
        obras={obras.map((o) => ({ id: o.id, codigo: o.codigo, nome: o.nome, estado: o.estado, editavel: ["em_curso", "em_preparacao"].includes(o.estado) && podeNaObra(s, o, "editar", "distribuicao") }))} />
    </div>
  );
}
