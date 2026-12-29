"use client";

import { startTransition, useActionState, useState } from "react";
import { TIPOS_FORNECEDOR, type TipoFornecedor } from "@/lib/compras";
import { pedirPropostasMapa, type ResultadoPedidos } from "@/app/(app)/fluxo-acoes";

type Fornecedor = { id: string; nome: string; email: string | null; tipos: TipoFornecedor[]; da_familia: boolean };
type Filtro = TipoFornecedor | "sem" | "";
const doTipo = (f: Fornecedor, t: Filtro) => !t || (t === "sem" ? !f.tipos.length : f.tipos.includes(t));
const simples = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Abre os rascunhos um a um; o browser pode pedir autorização para vários ficheiros seguidos. */
function descarregar(urls: string[]) {
  urls.forEach((u, i) => setTimeout(() => {
    const a = document.createElement("a");
    a.href = u; a.download = "";
    document.body.append(a); a.click(); a.remove();
  }, i * 600));
}

export function PedirPropostas({ mapaId, tipo: tipoMapa, fornecedores, hoje, aberto }: { mapaId: string; tipo: TipoFornecedor; fornecedores: Fornecedor[]; hoje: string; aberto: boolean }) {
  const [visivel, setVisivel] = useState(aberto);
  const [q, setQ] = useState("");
  // Começa no tipo do mapa; se nenhum fornecedor o tiver, mostra todos.
  const [tipo, setTipo] = useState<Filtro>(() => (fornecedores.some((f) => doTipo(f, tipoMapa)) ? tipoMapa : ""));
  const [escolhidos, setEscolhidos] = useState<Fornecedor[]>([]);
  const [estado, acao, pendente] = useActionState<ResultadoPedidos, FormData>(async (a, fd) => {
    const r = await pedirPropostasMapa(a, fd);
    if (r.pedidos) {
      setEscolhidos([]); setQ("");
      descarregar(r.pedidos.map((p) => `/mapas/${mapaId}/pedido/${p}`));
    }
    return r;
  }, {});
  const palavras = simples(q).split(/\s+/).filter(Boolean);
  const encontrados = fornecedores.filter((f) => palavras.every((p) => simples(f.nome).includes(p)));
  const lista = encontrados.filter((f) => doTipo(f, tipo));
  const alternar = (f: Fornecedor) => setEscolhidos((e) => (e.some((x) => x.id === f.id) ? e.filter((x) => x.id !== f.id) : [...e, f]));
  const semEmail = escolhidos.filter((f) => !f.email);

  return (
    <details className="cartao" open={visivel} onToggle={(e) => setVisivel(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Pedir propostas a fornecedores</summary>
      <form className="mt-3 grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => acao(fd)); }}>
        <input type="hidden" name="mapa_id" value={mapaId} />
        {escolhidos.map((f) => <input key={f.id} type="hidden" name="fornecedores" value={f.id} />)}
        <div className="space-y-2 sm:col-span-2">
          <label className="rotulo" htmlFor="pesquisa-fornecedor">Fornecedores *</label>
          <div className="flex flex-wrap gap-2">
          <select value={tipo} onChange={(e) => setTipo(e.target.value as Filtro)} aria-label="Tipo de fornecedor" className="campo w-48">
            <option value="">Todos os tipos</option>
            {Object.entries(TIPOS_FORNECEDOR).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            <option value="sem">Sem tipo</option>
          </select>
          <input id="pesquisa-fornecedor" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar fornecedor…" autoComplete="off" className="campo min-w-40 flex-1"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (lista.length === 1) { alternar(lista[0]); setQ(""); } } }} />
          </div>
          {escolhidos.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {escolhidos.map((f) => (
                <button key={f.id} type="button" onClick={() => alternar(f)} aria-label={`Retirar ${f.nome}`} className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-medium">{f.nome} ×</button>
              ))}
            </div>
          )}
          <div className="max-h-56 overflow-auto rounded-md border border-line p-2 text-sm">
            {[true, false].map((da) => {
              const g = lista.filter((f) => f.da_familia === da);
              return g.length > 0 && (
                <fieldset key={String(da)}>
                  <legend className="pt-1 text-xs font-semibold text-muted">{da ? "Desta família" : "Outros"}</legend>
                  {g.map((f) => (
                    <label key={f.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 hover:bg-brand-tint/40">
                      <input type="checkbox" checked={escolhidos.some((x) => x.id === f.id)} onChange={() => alternar(f)} />
                      <span>{f.nome}</span>{!f.email && <span className="text-xs text-muted">sem email</span>}
                    </label>
                  ))}
                </fieldset>
              );
            })}
            {!lista.length && (
              <p className="text-muted">Nenhum fornecedor encontrado{tipo && " neste tipo"}.{" "}
                {tipo && encontrados.length > 0 && <button type="button" className="font-semibold text-brand-ink hover:underline" onClick={() => setTipo("")}>Ver nos outros tipos ({encontrados.length})</button>}
              </p>
            )}
          </div>
        </div>
        <div>
          <label className="rotulo" htmlFor="data_pedido">Data do pedido *</label>
          <input id="data_pedido" name="data_pedido" type="date" defaultValue={hoje} required className="campo" />
          <p className="mt-2 text-xs text-muted">É criado um rascunho de email por fornecedor, com a lista de artigos e o modelo Excel em anexo, para abrir e enviar no Outlook. O texto muda-se em BACKOFFICE → Emails Padrão.</p>
        </div>
        <div className="col-span-full flex flex-wrap items-center gap-3">
          <button className="btn" disabled={pendente || !escolhidos.length}>{pendente ? "A registar…" : "Registar pedidos e criar emails"}</button>
          {semEmail.length > 0 && <p className="text-sm text-warning">Sem email na ficha: {semEmail.map((f) => f.nome).join(", ")}. O rascunho fica sem destinatário.</p>}
          {estado.erro && <p className="text-sm text-negative" role="alert">{estado.erro}</p>}
          {estado.ok && <p className="text-sm text-positive" role="status">{estado.ok} Os rascunhos foram descarregados; também estão em “Email” na coluna de cada fornecedor.</p>}
        </div>
      </form>
    </details>
  );
}
