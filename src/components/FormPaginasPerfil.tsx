import { Fragment } from "react";
import { guardarNiveis } from "@/app/(app)/acoes";
import { ACOES, ACOES_DOC, NOMES_ACAO, type Acao, type Ambito } from "@/lib/permissoes";
import { FormAcao } from "./FormAcao";

type Valores = Partial<Record<Acao, Ambito | null>>;
export type LinhaPagina = {
  pagina: string; itemId: string | null; nome: string; area: string; visto: boolean;
  /** null = Documentos: as permissões estão em cada tipo. */
  modulo: string | null; acoes: readonly Acao[]; proprio: readonly Acao[]; valores: Valores;
};
export type LinhaTipoDoc = { id: string; codigo: string | null; nome: string; ativo: boolean; valores: Valores };

const TEXTO = { proprio: "Próprio", todos: "Todos" } as const;
const COR = { proprio: "bg-warning-tint text-warning", todos: "bg-positive-tint text-positive" } as const;

/** Todas as páginas, por área: se aparecem no menu do perfil e o que ele pode fazer em cada uma. Os tipos de documento ficam por baixo de Documentos. */
export function FormPaginasPerfil({ perfil, paginas, tipos, soLeitura }: { perfil: string; paginas: LinhaPagina[]; tipos: LinhaTipoDoc[]; soLeitura: boolean }) {
  const areas = [...new Set(paginas.map((p) => p.area))];
  const celulas = (chave: string, nome: string, acoes: readonly Acao[], proprio: readonly Acao[], valores: Valores) => ACOES.map((a) => {
    const v = valores[a] === "proprio" && !proprio.includes(a) ? null : valores[a] ?? null;
    return (
      <td key={a} className="p-1 text-center">
        {!acoes.includes(a) ? null : soLeitura ? (
          <span className={`inline-block rounded px-2 py-0.5 text-xs ${v ? COR[v] : "text-muted"}`}>{v ? TEXTO[v] : "—"}</span>
        ) : (
          <select name={`${chave}.${a}`} defaultValue={v ?? ""} aria-label={`${nome}: ${NOMES_ACAO[a]}`} className="w-full min-w-20 rounded border border-line bg-surface-200 px-1 py-1 text-xs">
            <option value="">—</option>
            {proprio.includes(a) && <option value="proprio">Próprio</option>}
            <option value="todos">Todos</option>
          </select>
        )}
      </td>
    );
  });
  const tabela = (
    <div className="col-span-full overflow-x-auto">
      <table className="tabela min-w-[900px]">
        <thead><tr><th className="w-24">No menu</th><th>Página</th>{ACOES.map((a) => <th key={a} className="text-center">{NOMES_ACAO[a]}</th>)}</tr></thead>
        <tbody>
          {areas.map((area) => (
            <Fragment key={area}>
              <tr className="bg-surface-100"><td colSpan={2 + ACOES.length} className="font-semibold">{area}</td></tr>
              {paginas.filter((p) => p.area === area).map((p) => (
                <Fragment key={p.pagina}>
                  <tr>
                    <td>{p.itemId ? <input type="checkbox" name="itens" value={p.itemId} defaultChecked={p.visto} disabled={soLeitura} aria-label={`${p.nome} no menu`} /> : <span className="text-xs text-muted">—</span>}</td>
                    <td className="font-medium">{p.nome}</td>
                    {p.modulo ? celulas(p.modulo, p.nome, p.acoes, p.proprio, p.valores) : <td colSpan={ACOES.length} className="text-xs text-muted">Por tipo de documento: ligue os que este perfil usa e escolha as permissões de cada um.</td>}
                  </tr>
                  {!p.modulo && tipos.map((t) => (
                    <tr key={t.id} data-tipo={t.codigo ?? t.nome} className="has-[input[name=tipos]:not(:checked)]:[&_select]:opacity-40">
                      <td />
                      <td>
                        <label className="flex items-center gap-2 pl-4">
                          <input type="checkbox" name="tipos" value={t.id} defaultChecked={t.ativo} disabled={soLeitura} aria-label={`${t.nome} ativo`} />
                          {t.nome}{t.codigo && <span className="font-mono text-xs text-muted">{t.codigo}</span>}
                        </label>
                      </td>
                      {celulas(`doc:${t.id}`, t.nome, ACOES_DOC, ACOES_DOC, t.valores)}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
  if (soLeitura) return tabela;
  return <FormAcao acao={guardarNiveis} botao="Guardar acessos"><input type="hidden" name="perfil" value={perfil} />{tabela}</FormAcao>;
}
