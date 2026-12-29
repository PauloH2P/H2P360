import Link from "next/link";

export const ESTADOS_FILTRO_MAPA = { aberto: "Por adjudicar", adjudicado: "Adjudicados" } as const;

export function FiltroMapas({ base, obras, obra, estado, q, ver }: { base: string; ver?: string; obras: { id: string; codigo: string; nome: string }[]; obra?: string; estado?: string; q: string }) {
  return (
    <form className="cartao grid gap-3 sm:grid-cols-4">
      {ver && <input type="hidden" name="ver" value={ver} />}
      <select name="obra" defaultValue={obra ?? ""} className="campo" aria-label="Obra">
        <option value="">Todas as obras</option>
        {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
      </select>
      <select name="estado" defaultValue={estado ?? ""} className="campo" aria-label="Estado">
        <option value="">Todos</option>
        {Object.entries(ESTADOS_FILTRO_MAPA).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
      </select>
      <input name="q" defaultValue={q} placeholder="Família ou fornecedor" aria-label="Procurar" className="campo" />
      <div className="flex gap-2"><button className="btn">Filtrar</button><Link href={ver ? `${base}?ver=${ver}` : base} className="btn-sec">Limpar</Link></div>
    </form>
  );
}
