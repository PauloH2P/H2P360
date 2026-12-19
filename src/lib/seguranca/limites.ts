import "server-only";
import { sql } from "@/lib/db";

/**
 * Limite de pedidos por janela fixa, guardado em Postgres (funciona com várias instâncias / serverless).
 * Devolve true se o pedido pode continuar.
 */
export async function dentroDoLimite(chave: string, maximo: number, janelaSegundos: number): Promise<boolean> {
  const [linha] = await sql<{ contagem: number }[]>`
    insert into limites_pedidos (chave, janela_inicio, contagem) values (${chave}, now(), 1)
    on conflict (chave) do update set
      contagem = case when limites_pedidos.janela_inicio < now() - make_interval(secs => ${janelaSegundos})
                      then 1 else limites_pedidos.contagem + 1 end,
      janela_inicio = case when limites_pedidos.janela_inicio < now() - make_interval(secs => ${janelaSegundos})
                      then now() else limites_pedidos.janela_inicio end
    returning contagem`;
  // Limpeza ocasional de janelas antigas
  if (Math.random() < 0.02) await sql`delete from limites_pedidos where janela_inicio < now() - interval '1 day'`;
  return linha.contagem <= maximo;
}
