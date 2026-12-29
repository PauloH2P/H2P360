import Link from "next/link";
import { exigir } from "@/lib/auth";
import { PERFIS, podeTodos } from "@/lib/permissoes";
import { listarColaboradores } from "@/lib/dados/colaboradores";
import { empresasDeTrabalhadores } from "@/lib/dados/empresas";
import { estadoDocumento } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { FormColaborador, FormMudarEmpresa } from "@/components/FormColaborador";

const COR = { expirado: "text-negative", a_expirar: "text-warning", ok: "", sem_validade: "" } as const;

/** Lista única de trabalhadores (H2P e subempreiteiros), em cartões, com pesquisa por nome, NIF ou categoria. */
export default async function TrabalhadoresPage({ searchParams }: PageProps<"/colaboradores">) {
  const s = await exigir("trabalhadores", "ver");
  const gerir = podeTodos(s, "trabalhadores", "gerir");
  const sp = await searchParams;
  const empresas = await empresasDeTrabalhadores();
  const filtro = typeof sp.empresa === "string" && empresas.some((e) => e.id === sp.empresa) ? sp.empresa : undefined;
  const texto = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const lista = await listarColaboradores({ empresaId: filtro, texto: texto || undefined });
  const qs = (o: { empresa?: string }) => `/colaboradores?${new URLSearchParams({ ...(o.empresa ? { empresa: o.empresa } : {}), ...(texto ? { q: texto } : {}) })}`;
  const chip = (ativo: boolean) => `rounded-full px-3 py-1 ${ativo ? "bg-brand text-ink font-semibold" : "bg-surface-200 border border-line-strong"}`;

  return (
    <div className="space-y-4">
      {podeTodos(s, "empresas", "ver") && <Link href="/empresas" className="text-sm text-brand-ink hover:underline">← Empresas</Link>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Trabalhadores</h1>
        {gerir && <a href="#novo" className="btn">Novo trabalhador</a>}
      </div>
      <form action="/colaboradores" className="flex flex-wrap items-end gap-2">
        {filtro && <input type="hidden" name="empresa" value={filtro} />}
        <div className="min-w-64 flex-1">
          <label className="rotulo" htmlFor="t-q">Pesquisar</label>
          <input id="t-q" name="q" defaultValue={texto} placeholder="Nome, NIF ou categoria" className="campo" />
        </div>
        <button className="btn-sec">Pesquisar</button>
      </form>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href={qs({})} className={chip(!filtro)}>Todas as empresas</Link>
        {empresas.map((e) => <Link key={e.id} href={qs({ empresa: e.id })} className={chip(filtro === e.id)}>{e.e_propria ? "H2P" : e.nome}</Link>)}
      </div>
      {gerir && (
        <div className="cartao space-y-1">
          <FormMudarEmpresa empresas={empresas} />
          <p className="text-xs text-muted">Marque os trabalhadores nos cartões. A outra empresa tem de existir em QAS, Empresas.</p>
        </div>
      )}

      {lista.length === 0 ? <div className="cartao text-sm text-muted">Nenhum trabalhador encontrado.</div> : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((c) => {
            const ident = c.cc_numero ? ["CC", c.cc_numero, c.cc_validade] : c.tr_numero ? ["Tít. residência", c.tr_numero, c.tr_validade]
              : c.passaporte_numero ? ["Passaporte", c.passaporte_numero, c.passaporte_validade] : null;
            const est = ident?.[2] ? estadoDocumento(ident[2] as string) : "sem_validade";
            return (
              <li key={c.id} className={`cartao flex flex-col gap-2 ${c.ativo ? "" : "opacity-60"}`}>
                <div className="flex items-start gap-2">
                  {gerir && <input type="checkbox" name="ids" value={c.id} form="mudar-empresa" aria-label={`Marcar ${c.nome}`} className="mt-1" />}
                  <div className="min-w-0 flex-1">
                    <Link href={`/colaboradores/${c.id}?de=lista`} className="font-semibold text-brand-ink hover:underline">{c.nome}</Link>
                    {!c.ativo && <span className="ml-1 text-xs">(inativo)</span>}
                    <div className="text-xs text-muted">{c.empresa_propria ? "H2P" : c.empresa} · {c.categoria ?? "sem categoria"}</div>
                  </div>
                  <span className="whitespace-nowrap text-xs text-muted">{PERFIS[c.perfil]}{c.tem_conta ? " ✓" : ""}</span>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 text-xs">
                  <dt className="text-muted">NIF</dt><dd className="tabular-nums">{c.nif ?? "—"}</dd>
                  <dt className="text-muted">NISS</dt><dd className="tabular-nums">{c.niss ?? "—"}</dd>
                  <dt className="text-muted">{ident ? ident[0] : "Identificação"}</dt>
                  <dd className={COR[est]}>{ident ? `${ident[1]}${ident[2] ? ` · ${dataPt(ident[2] as string)}` : ""}` : "—"}</dd>
                </dl>
                <div className="mt-auto flex gap-2 text-sm">
                  <Link href={`/colaboradores/${c.id}?de=lista#obras`} className="btn-sec">Obras ({c.n_obras})</Link>
                  <Link href={`/colaboradores/${c.id}?de=lista#documentos`} className="btn-sec">Documentos</Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {gerir && <div id="novo" className="cartao scroll-mt-4">
        <h2 className="mb-3 font-semibold">Novo trabalhador</h2>
        <FormColaborador empresas={empresas} c={filtro ? { empresa_id: filtro } : {}} />
        <p className="mt-3 text-xs text-muted">
          Qualquer trabalhador, da H2P ou de um subempreiteiro, pode ter acesso à app: com email de login registado, um ADMIN gera em Utilizadores
          o link para definir a password e envia-o à pessoa.
        </p>
      </div>}
    </div>
  );
}
