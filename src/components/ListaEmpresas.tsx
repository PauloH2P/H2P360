import Link from "next/link";
import type { EmpresaLista } from "@/lib/dados/empresas";

/** Lista de clientes e donos de obra. */
export function ListaEmpresas({ empresas, texto, inativas, criar }: {
  empresas: EmpresaLista[]; texto: string; inativas: boolean; criar: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Clientes e donos de obra</h1>
        {criar && <Link href={`/empresas/nova?tipo=cliente`} className="btn">+ Nova empresa</Link>}
      </div>
      <form className="flex flex-wrap items-end gap-2" action="/clientes">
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
