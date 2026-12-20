import "server-only";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { converterRespostaNifPt, erroNifPt, type DadosNif } from "@/lib/nif";
import { ErroApp } from "@/lib/dados/erros";
import { lerConfiguracao } from "@/lib/dados/tabelas";

/** Uma consulta guardada vale 180 dias; depois volta a perguntar ao NIF.PT (moradas e estados mudam). */
const VALIDADE_DIAS = 180;

/** A chave vem de BACKOFFICE > Configurações; se lá estiver vazia, usa a variável de ambiente. */
async function chaveNifPt() {
  return (await lerConfiguracao("nifpt_api_key").catch(() => null)) || env().NIFPT_API_KEY;
}

export const nifPtConfigurado = async () => !!(await chaveNifPt());

/**
 * Procura um NIF: primeiro na cache (tabela nif_cache), depois no NIF.PT com a chave do servidor.
 * A chave nunca sai do servidor nem aparece em registos de erro.
 */
export async function procurarNifBD(nif: string): Promise<DadosNif | null> {
  const [guardado] = await sql<{ dados: DadosNif }[]>`
    select dados from nif_cache where nif = ${nif} and consultado_em > now() - make_interval(days => ${VALIDADE_DIAS})`;
  if (guardado) return guardado.dados;

  const chave = await chaveNifPt();
  if (!chave) throw new ErroApp("A pesquisa no NIF.PT ainda não está configurada (falta a chave no servidor).");

  const url = new URL("https://www.nif.pt/");
  url.searchParams.set("json", "1");
  url.searchParams.set("q", nif);
  url.searchParams.set("key", chave);

  let resposta: unknown;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    resposta = await r.json();
  } catch (e) {
    console.error("[nif.pt] falha na consulta:", e instanceof Error ? e.message.replaceAll(chave, "***") : "erro");
    throw new ErroApp("O NIF.PT não respondeu. Tente daqui a pouco ou preencha à mão.");
  }

  const dados = converterRespostaNifPt(nif, resposta);
  if (!dados) {
    const erro = erroNifPt(resposta);
    if (erro && /cr[eé]dit|limit/i.test(erro)) throw new ErroApp("Os créditos do NIF.PT acabaram. Preencha à mão por agora.");
    return null;
  }
  await sql`
    insert into nif_cache (nif, dados) values (${nif}, ${sql.json(dados)})
    on conflict (nif) do update set dados = excluded.dados, consultado_em = now()`;
  return dados;
}
