import Link from "next/link";
import type { EmpresaLista, Tipo } from "@/lib/dados/empresas";

/** Lista de clientes/donos de obra ou de subempreiteiros (a mesma tabela de empresas). */
export function ListaEmpresas({ tipo, empresas, texto, inativas, criar }: {
  tipo: Tipo; empresas: EmpresaLista[]; texto: string; inativas: boolean; criar: boolean;
}) {
  const base = tipo === "cliente" ? "/clientes" : "/subempreiteiros";
  const sub = tipo === "subempreiteiro";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{sub ? "Subempreiteiros" : "Clientes e donos de obra"}</h1>
        {criar && <Link href={`/empresas/nova?tipo=${tipo}`} className="btn">+ Nova empresa</Link>}
      </div>
      <form className="flex flex-wrap items-end gap-2" action={base}>
        <div className="min-w-60 flex-1">
          <label className="rotulo" htmlFor="q">Procurar</label>
          <input id="q" name="q" defaultValue={texto} placeholder="Nome, NIF ou localidade" className="campo" />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="inativas" value="1" defaultChecked={inativas} /> Mostrar inativas</label>
        <button className="btn-sec">Filtrar</button>
      </form>
      {empresas.length === 0 ? <div className="cartao text-sm text-muted">Nenhuma empresa encontrada.</div> : (
        <div className="cartao overflow-x-auto p-0">
          <table className="tabela">
            <thead>
              <tr>
                <th>Empresa</th><th>NIF</th><th>Localidade</th><th>Contacto</th><th className="text-right">Obras</th>
                {sub && <><th className="text-right">Trabalhadores</th><th>Documentos</th></>}
              </tr>
            </thead>
            <tbody>
              {empresas.map((e) => (
                <tr key={e.id} className={`hover:bg-brand-tint/40 ${e.ativa ? "" : "opacity-60"}`}>
                  <td>
                    <Link href={`/empresas/${e.id}`} className="font-semibold text-brand-ink hover:underline">{e.nome}</Link>
                    <div className="text-xs text-muted">
                      {[e.e_cliente && "Cliente", e.e_dono_obra && "Dono de obra", e.e_subempreiteiro && "Subempreiteiro"].filter(Boolean).join(" · ")}
                      {!e.ativa && " · inativa"}
                    </div>
                  </td>
                  <td className="font-mono text-xs">{e.nif ?? <span className="text-warning">sem NIF</span>}</td>
                  <td className="text-xs">{e.localidade ?? "—"}</td>
                  <td className="text-xs">{e.email ?? e.telefone ?? "—"}</td>
                  <td className="text-right tabular-nums">{e.n_obras}</td>
                  {sub && (
                    <>
                      <td className="text-right tabular-nums">{e.n_trabalhadores}</td>
                      <td className="text-xs">
                        {e.docs_expirados > 0 && <span className="mr-1 rounded-full bg-negative-tint px-2 py-0.5 text-negative">{e.docs_expirados} expirados</span>}
                        {e.docs_a_expirar > 0 && <span className="rounded-full bg-warning-tint px-2 py-0.5 text-warning">{e.docs_a_expirar} a expirar</span>}
                        {!e.docs_expirados && !e.docs_a_expirar && <span className="text-positive">Em dia</span>}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
