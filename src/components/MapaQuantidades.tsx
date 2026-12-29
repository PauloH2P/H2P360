"use client";

import { useEffect, useRef, useState } from "react";
import type { RespostaMapa } from "@/lib/dados/mapa-orcamento";

/** Preenche a Orç_SECOS com o mapa do cliente e mostra o que há a confirmar. `logo`: começa sem esperar pelo botão. */
export function MapaQuantidades({ id, logo = false }: { id: string; logo?: boolean }) {
  const [r, setR] = useState<RespostaMapa | null>(null);
  const [ocupado, setOcupado] = useState(logo);
  const [escolha, setEscolha] = useState("");
  const comecou = useRef(false);

  async function pedir(ficheiros: string[]) {
    let d: RespostaMapa;
    try { d = await (await fetch(`/orcamentos/${id}/mapa`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ficheiros }) })).json(); }
    catch { d = { erro: "Sem resposta do servidor. Veja no Excel se o mapa ficou copiado antes de repetir." }; }
    setR(d); setOcupado(false);
  }
  const preencher = (ficheiros: string[] = []) => { setOcupado(true); void pedir(ficheiros); };
  useEffect(() => {
    if (!logo || comecou.current) return;
    comecou.current = true;
    void pedir([]);
    // só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (ocupado) return <p role="status" className="text-sm text-muted">A ler o mapa de quantidades e a preencher a Orç_SECOS… Não feche esta página.</p>;
  if (r && "ok" in r) return (
    <div className="space-y-2 text-sm" role="status">
      <p className="font-semibold text-positive">✓ Orç_SECOS preenchida: {r.resumo.artigos} artigos, nas linhas {r.de} a {r.ate}.</p>
      <p>Mapa lido: {r.ficheiros.join(" e ")}. {r.inseridas > 0 && `O modelo não chegava: acrescentei ${r.inseridas} linhas com as fórmulas. `}<a href={r.link} target="_blank" rel="noopener noreferrer" className="text-brand-ink hover:underline">Abrir {r.excel}</a></p>
      <p className="flex flex-wrap gap-1.5">{Object.entries(r.resumo.familias).sort(([, a], [, b]) => b - a).map(([f, n]) => <span key={f} className="rounded bg-brand-tint px-1.5 py-0.5 text-xs"><b>{f}</b> {n}</span>)}</p>
      {r.resumo.avisos.length > 0 && <ul className="space-y-1 rounded-md bg-warning-tint px-3 py-2 text-warning">{r.resumo.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
      <p className="text-muted">As siglas são uma proposta, com as regras da equipa. Confirme-as antes de pedir preços.</p>
    </div>
  );
  return (
    <div className="space-y-2 text-sm">
      {r && "erro" in r && <p role="alert" className="text-negative">{r.erro}</p>}
      {r && "escolher" in r ? (
        <div className="flex flex-wrap items-center gap-2">
          <label className="w-full" htmlFor="mapa_ficheiro">{r.motivo}</label>
          <select id="mapa_ficheiro" className="campo max-w-md" value={escolha} onChange={(e) => setEscolha(e.target.value)}>
            <option value="">Escolher…</option>
            {r.escolher.map((n) => <option key={n}>{n}</option>)}
          </select>
          <button type="button" className="btn" disabled={!escolha} onClick={() => preencher([escolha])}>Preencher</button>
        </div>
      ) : <button type="button" className="btn-sec" onClick={() => preencher()}>{r ? "Tentar outra vez" : "Preencher a Orç_SECOS"}</button>}
    </div>
  );
}
