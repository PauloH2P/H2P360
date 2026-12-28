import "server-only";
import { env } from "@/lib/env";
import { enderecoTOConline, lerAutorizacao, lerSeries, urlRecurso, type SerieTOConline } from "@/lib/toconline";
import { lerFaturasTOConline, type FaturaLida } from "@/lib/financeiro";
import { ErroApp } from "./erros";
import { lerConfiguracao } from "./tabelas";

// Ligação à API do TOConline (OAuth 2, âmbito commercial). O segredo e os tokens nunca saem do servidor nem vão para os registos.

/**
 * O endereço de retorno tem de ser o registado em «Dados API»: o do Postman.json da H2P ou o que o TOConline põe por omissão.
 * Só se lê o código da resposta; nunca se segue o endereço.
 */
const RETORNOS = ["http://127.0.0.1:4080/oauth/callback", "https://oauth.pstmn.io/v1/callback"];

type Credenciais = { client: string; segredo: string; oauth: string; api: string };

async function credenciais(): Promise<Credenciais> {
  const [client, segredo, oauth, api] = await Promise.all(
    (["toconline_client_id", "toconline_client_secret", "toconline_oauth_url", "toconline_api_url"] as const).map((k) => lerConfiguracao(k)));
  if (!client || !segredo || !oauth || !api) throw new ErroApp("Faltam dados do TOConline: preencha os quatro campos e guarde cada um.");
  const teste = env().TOCONLINE_URL_TESTE;
  const o = enderecoTOConline(oauth, teste), a = enderecoTOConline(api, teste);
  if (!o || !a) throw new ErroApp("Os endereços do TOConline têm de começar por https:// e ser de toconline.pt.");
  return { client, segredo, oauth: o, api: a };
}

async function pedir(url: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), cache: "no-store", redirect: "manual" });
  } catch (e) {
    console.error("[toconline] sem resposta:", e instanceof Error ? e.name : "erro");
    throw new ErroApp("O TOConline não respondeu. Confirme os endereços e tente daqui a pouco.");
  }
}

let token: { chave: string; valor: string; expira: number } | null = null;

async function obterToken(c: Credenciais): Promise<string> {
  const chave = JSON.stringify(c);
  if (token?.chave === chave && token.expira > Date.now() + 60_000) return token.valor;
  // 1.º passo: o código vem no endereço para onde o TOConline reencaminha.
  let codigo: string | null = null;
  for (const retorno of RETORNOS) {
    const auth = await pedir(`${c.oauth}/auth?${new URLSearchParams({ client_id: c.client, redirect_uri: retorno, response_type: "code", scope: "commercial" })}`);
    const r = lerAutorizacao(auth.headers.get("location"), c.oauth);
    codigo = r.codigo;
    if (codigo) break;
    console.error("[toconline] autorização sem código:", auth.status, new URL(retorno).host, r.erro ?? "sem erro indicado");
  }
  if (!codigo) throw new ErroApp("O TOConline não autorizou a ligação. Confirme o client_id, o endereço OAuth e o endereço de retorno (redirect) nos Dados API.");
  // 2.º passo: troca o código pelo token (4 horas).
  const r = await pedir(`${c.oauth}/token`, {
    method: "POST",
    headers: { accept: "application/json", authorization: `Basic ${Buffer.from(`${c.client}:${c.segredo}`).toString("base64")}` },
    body: new URLSearchParams({ grant_type: "authorization_code", code: codigo, scope: "commercial" }),
  });
  const d = await r.json().catch(() => ({})) as { access_token?: string; expires_in?: number };
  if (!r.ok || !d.access_token) {
    console.error("[toconline] token recusado:", r.status);
    throw new ErroApp("O TOConline recusou o segredo. Confirme o client_secret.");
  }
  token = { chave, valor: d.access_token, expira: Date.now() + (d.expires_in ?? 14_400) * 1000 };
  return token.valor;
}

/** Séries de documentos da empresa. Só lê: serve para testar a ligação sem emitir nada. */
export async function seriesTOConline(): Promise<SerieTOConline[]> {
  const c = await credenciais();
  const r = await pedir(`${urlRecurso(c.api, "commercial_document_series")}?${new URLSearchParams({ "page[size]": "200" })}`, {
    headers: { accept: "application/json", "content-type": "application/vnd.api+json", authorization: `Bearer ${await obterToken(c)}` },
  });
  if (r.status === 401) token = null;
  const series = r.ok ? lerSeries(await r.json().catch(() => null)) : null;
  if (!series) {
    console.error("[toconline] séries:", r.status);
    throw new ErroApp(r.status === 401 || r.status === 403 ? "O TOConline não deu acesso aos dados da empresa." : `O TOConline respondeu com um erro (${r.status}). Confirme o endereço da API.`);
  }
  return series;
}

const POR_PAGINA = 100, MAX_PAGINAS = 100;

/** Todos os documentos de venda finalizados (status 1). Só lê. Falha em vez de devolver uma lista incompleta. */
export async function faturasTOConline(): Promise<FaturaLida[]> {
  const c = await credenciais();
  const vistos = new Set<string>(), faturas = new Map<string, FaturaLida>();
  for (let n = 1; n <= MAX_PAGINAS; n++) {
    const r = await pedir(`${urlRecurso(c.api, "commercial_sales_documents")}?${new URLSearchParams({ "filter[status]": "1", "page[size]": String(POR_PAGINA), "page[number]": String(n) })}`, {
      headers: { accept: "application/json", "content-type": "application/vnd.api+json", authorization: `Bearer ${await obterToken(c)}` },
    });
    if (r.status === 401) token = null;
    const p = r.ok ? lerFaturasTOConline(await r.json().catch(() => null)) : null;
    if (!p) {
      console.error("[toconline] documentos de venda:", r.status);
      throw new ErroApp(r.status === 401 || r.status === 403 ? "O TOConline não deu acesso às faturas de venda." : `O TOConline respondeu com um erro (${r.status}) ao pedir as faturas.`);
    }
    for (const f of p.faturas) faturas.set(f.numero, f);
    // Acaba numa página vazia, ou se vier tudo de uma vez. Uma página repetida sem isso é uma lista incompleta.
    if (!p.ids.length) return [...faturas.values()];
    if (p.ids.every((id) => vistos.has(id))) {
      if (p.ids.length > POR_PAGINA) return [...faturas.values()];
      console.error("[toconline] a paginação repetiu a página", n);
      throw new ErroApp("O TOConline só devolveu parte das faturas. Nada foi alterado.");
    }
    p.ids.forEach((id) => vistos.add(id));
  }
  throw new ErroApp("Há demasiadas faturas no TOConline para ler de uma vez. Nada foi alterado.");
}
