import "server-only";
import { sql } from "@/lib/db";
import { EMAILS_PADRAO, type CodigoEmail } from "@/lib/emails";

type Linha = { codigo: string; assunto: string; corpo: string; atualizado_em: string; autor: string | null };

/** Antes da migração 0022 a tabela não existe: usa-se o texto de origem. */
async function gravados(): Promise<Linha[]> {
  try {
    return await sql<Linha[]>`select e.codigo, e.assunto, e.corpo, e.atualizado_em, c.nome as autor from emails_padrao e left join colaboradores c on c.id = e.atualizado_por`;
  } catch (e) {
    if ((e as { code?: string }).code === "42P01") return [];
    throw e;
  }
}

export async function listarEmailsPadrao() {
  const g = await gravados();
  return (Object.keys(EMAILS_PADRAO) as CodigoEmail[]).map((codigo) => {
    const l = g.find((x) => x.codigo === codigo);
    const o = EMAILS_PADRAO[codigo];
    return { codigo, nome: o.nome, ajuda: o.ajuda, assunto: l?.assunto ?? o.assunto, corpo: l?.corpo ?? o.corpo, atualizado_em: l?.atualizado_em ?? null, autor: l?.autor ?? null };
  });
}
export const obterEmailPadrao = async (codigo: CodigoEmail) => (await listarEmailsPadrao()).find((e) => e.codigo === codigo)!;

export async function guardarEmailPadraoBD(d: { codigo: CodigoEmail; assunto: string; corpo: string }, autor: string) {
  await sql`insert into emails_padrao ${sql({ ...d, atualizado_por: autor })}
            on conflict (codigo) do update set assunto = excluded.assunto, corpo = excluded.corpo, atualizado_em = now(), atualizado_por = excluded.atualizado_por`;
}
