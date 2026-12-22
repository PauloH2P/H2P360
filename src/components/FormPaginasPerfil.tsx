import { Fragment } from "react";
import { guardarPaginasPerfil } from "@/app/(app)/acoes";
import { FormAcao } from "./FormAcao";
import { Pilula } from "./Campos";

type Linha = { pagina: string; itemId: string | null; nome: string; area: string; modulo: string; ambito: "todos" | "proprio" | null; visto: boolean };
const ACESSO = { todos: ["ok", "Todos os registos"], proprio: ["aviso", "Só o próprio"] } as const;

/** Todas as páginas da plataforma, por área: se aparecem no menu do perfil e o que a permissão do módulo deixa ver. */
export function FormPaginasPerfil({ perfil, paginas, soLeitura }: { perfil: string; paginas: Linha[]; soLeitura: boolean }) {
  const areas = [...new Set(paginas.map((p) => p.area))];
  const tabela = (
    <div className="col-span-full overflow-x-auto">
      <table className="tabela">
        <thead><tr><th className="w-24">No menu</th><th>Página</th><th>Módulo</th><th>Acesso</th></tr></thead>
        <tbody>
          {areas.map((a) => (
            <Fragment key={a}>
              <tr className="bg-surface-100"><td colSpan={4} className="font-semibold">{a}</td></tr>
              {paginas.filter((p) => p.area === a).map((p) => (
                <tr key={p.pagina}>
                  <td>{p.itemId ? <input type="checkbox" name="itens" value={p.itemId} defaultChecked={p.visto} disabled={soLeitura} aria-label={`${p.nome} no menu`} /> : <span className="text-xs text-muted">—</span>}</td>
                  <td className="font-medium">{p.nome}</td>
                  <td className="text-xs">{p.modulo}</td>
                  <td>{p.ambito ? <Pilula cor={ACESSO[p.ambito][0]}>{ACESSO[p.ambito][1]}</Pilula> : <Pilula cor={p.itemId && p.visto ? "mau" : "neutro"}>Sem permissão</Pilula>}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
  if (soLeitura) return tabela;
  return <FormAcao acao={guardarPaginasPerfil} botao="Guardar páginas"><input type="hidden" name="perfil" value={perfil} />{tabela}</FormAcao>;
}
