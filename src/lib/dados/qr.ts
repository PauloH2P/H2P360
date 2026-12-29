import "server-only";
import { sql } from "@/lib/db";
import { pode, type Quem } from "@/lib/permissoes";
import type { lerCodigoQr } from "@/lib/fluxo";

/** Caminho da ficha a que o código pertence, ou null se não existir ou a pessoa não a puder ver. */
export async function identificarBD(q: Quem, c: NonNullable<ReturnType<typeof lerCodigoQr>>): Promise<string | null> {
  const id = "id" in c ? c.id : null;
  const cod = "codigo" in c ? c.codigo.toUpperCase() : null;
  const simples = cod?.replace(/[^A-Z0-9]/g, "") || null; // matrícula escrita com ou sem traços
  const linhas = await sql<{ tipo: "ferramentas" | "viaturas"; id: string; dono: string | null }[]>`
    select 'ferramentas' as tipo, id, colaborador_id as dono from ferramentas
     where id = ${"tipo" in c && c.tipo === "ferramentas" ? id : null}::uuid or upper(n_inventario) = ${cod} or upper(n_serie) = ${cod}
    union all
    select 'viaturas', id, colaborador_id from viaturas
     where id = ${"tipo" in c && c.tipo === "viaturas" ? id : null}::uuid or replace(replace(replace(upper(matricula), '-', ''), ' ', ''), '.', '') = ${simples}
    limit 10`;
  const l = linhas.find((x) => pode(q, x.tipo === "ferramentas" ? "equipamentos" : "frota", "ver", x.dono));
  return l ? `/${l.tipo}/${l.id}` : null;
}
