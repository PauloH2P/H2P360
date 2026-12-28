import "server-only";
import { env } from "@/lib/env";
import { HOST, caminhoNaBiblioteca, caminhoValido, ePastaDaObra, nomePastaObra } from "@/lib/sharepoint";
import { acharPasta, nomeSeguro } from "@/lib/qas";
import { ErroApp } from "./erros";
import { CONFIGURACOES, lerConfiguracao } from "./tabelas";

// Pastas das obras no site GESTAO, pela Microsoft Graph, com uma aplicação própria do Microsoft Entra (docs/SHAREPOINT.md).
// O segredo e os tokens nunca saem do servidor.

const ESPERA_COPIA_MS = 40_000;

type Credenciais = { tenant: string; client: string; segredo: string };

/** As de BACKOFFICE > Configurações; o que lá faltar vem das variáveis de ambiente. */
async function credenciais(): Promise<Credenciais | null> {
  const [t, c, s] = await Promise.all((["m365_tenant_id", "m365_client_id", "m365_client_secret"] as const).map((k) => lerConfiguracao(k).catch(() => null)));
  const e = env();
  const tenant = t || e.M365_TENANT_ID, client = c || e.M365_CLIENT_ID, segredo = s || e.M365_CLIENT_SECRET;
  return tenant && client && segredo ? { tenant, client, segredo } : null;
}

const pastaConfigurada = async (chave: "pasta_obras" | "pasta_modelo_obra" | "pasta_empresas" | "pasta_trabalhadores") => {
  const { padrao } = CONFIGURACOES[chave];
  return caminhoNaBiblioteca((await lerConfiguracao(chave)) || padrao) ?? padrao;
};

export const sharepointConfigurado = async () => !!(await credenciais());

/** Local proposto para a pasta de uma obra nova; null se a ligação ao SharePoint não estiver configurada. */
export const localProposto = async () => ((await credenciais()) ? pastaConfigurada("pasta_obras") : null);

// ---------- Microsoft Graph ----------

let token: { chave: string; valor: string; expira: number } | null = null;

async function obterToken(): Promise<string> {
  const c = await credenciais();
  if (!c) throw new ErroApp("A ligação ao SharePoint ainda não está configurada (BACKOFFICE > Configurações).");
  const chave = `${c.tenant}|${c.client}|${c.segredo}`;
  if (token?.chave === chave && token.expira > Date.now() + 60_000) return token.valor;
  const base = env().M365_URL_TESTE ?? "https://login.microsoftonline.com";
  const r = await pedir(`${base}/${encodeURIComponent(c.tenant)}/oauth2/v2.0/token`, {
    method: "POST",
    body: new URLSearchParams({ client_id: c.client, client_secret: c.segredo, grant_type: "client_credentials", scope: "https://graph.microsoft.com/.default" }),
  });
  const d = await r.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !d.access_token) {
    console.error("[sharepoint] token recusado:", r.status, d.error);
    throw new ErroApp("A Microsoft recusou as credenciais do SharePoint. Confirme-as em BACKOFFICE > Configurações (o segredo pode ter expirado).");
  }
  token = { chave, valor: d.access_token, expira: Date.now() + (d.expires_in ?? 3600) * 1000 };
  return token.valor;
}

async function pedir(url: string, init: RequestInit = {}, espera = 15_000): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(espera), cache: "no-store", redirect: "manual" });
  } catch (e) {
    console.error("[sharepoint] sem resposta:", e instanceof Error ? e.name : "erro");
    throw new ErroApp("O SharePoint não respondeu. Tente daqui a pouco.");
  }
}

/** Pedido à Graph. Um 404 devolve null; os outros erros passam a mensagem para o utilizador. */
async function graph(caminho: string, corpo?: unknown, ficheiro?: { dados: Buffer; mime: string }): Promise<Response | null> {
  const url = caminho.startsWith("https://") || caminho.startsWith("http://") ? caminho : `${env().M365_URL_TESTE ?? "https://graph.microsoft.com"}/v1.0${caminho}`;
  const r = await pedir(url, {
    method: ficheiro ? "PUT" : corpo ? "POST" : "GET",
    headers: { authorization: `Bearer ${await obterToken()}`, ...(ficheiro ? { "content-type": ficheiro.mime } : corpo ? { "content-type": "application/json" } : {}) },
    body: ficheiro ? new Uint8Array(ficheiro.dados) : corpo ? JSON.stringify(corpo) : undefined,
  }, ficheiro ? 60_000 : undefined);
  if (r.ok) return r;
  if (r.status === 404) return null;
  console.error("[sharepoint] Graph:", r.status, ((await r.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code);
  if (r.status === 423) throw new ErroApp("O ficheiro está aberto por outra pessoa no SharePoint. Peça para o fechar e tente outra vez.");
  if (r.status === 401 || r.status === 403) throw new ErroApp("A app não tem autorização para escrever no site GESTAO.");
  if (r.status === 429 || r.status === 503) throw new ErroApp("O SharePoint está ocupado. Tente daqui a um minuto.");
  throw new ErroApp("O SharePoint recusou o pedido.");
}

type Item = { id: string; name: string; webUrl: string; folder?: object };
const json = async <T>(r: Response | null) => (r ? (await r.json()) as T : null);

let idBiblioteca: string | null = null;
async function biblioteca(): Promise<string> {
  if (idBiblioteca) return idBiblioteca;
  const d = await json<{ id: string }>(await graph(`/sites/${HOST}:/sites/GESTAO:/drive?$select=id`));
  if (!d) throw new ErroApp("O site GESTAO não foi encontrado no SharePoint.");
  return (idBiblioteca = d.id);
}

const enderecoDe = (drive: string, caminho: string) => `/drives/${drive}/root:/${caminho.split("/").map(encodeURIComponent).join("/")}`;

async function pasta(drive: string, caminho: string): Promise<Item> {
  const i = await json<Item>(await graph(`${enderecoDe(drive, caminho)}?$select=id,name,webUrl,folder`));
  if (!i?.folder) throw new ErroApp(`A pasta «${caminho}» não existe no site GESTAO.`);
  return i;
}

async function subpastas(drive: string, caminho: string, seFaltar?: string[]): Promise<string[]> {
  const nomes: string[] = [];
  let url: string | undefined = `${enderecoDe(drive, caminho)}:/children?$select=name,folder&$top=500`;
  while (url) {
    const p: { value: Item[]; "@odata.nextLink"?: string } | null = await json(await graph(url));
    if (!p && seFaltar) return seFaltar;
    if (!p) throw new ErroApp(`A pasta «${caminho}» não existe no site GESTAO.`);
    nomes.push(...p.value.filter((i) => i.folder).map((i) => i.name));
    url = p["@odata.nextLink"];
  }
  return nomes.sort((a, b) => a.localeCompare(b, "pt", { numeric: true }));
}

/** Só leitura, para encontrar a pasta de um registo. Quem chama confirma antes que a pessoa pode ver o registo. */
export const nomesSubpastas = async (caminho: string) => subpastas(await biblioteca(), caminho);
export async function existePasta(caminho: string): Promise<boolean> {
  return !!(await json<Item>(await graph(`${enderecoDe(await biblioteca(), caminho)}?$select=id,name,webUrl,folder`)))?.folder;
}

/** Só se mexe dentro da pasta de topo das obras (ex.: 2_PRODUCAO): a aplicação vê o site todo, quem a usa pode não ver. */
async function localPermitido(texto: string | null): Promise<string> {
  const proposto = await pastaConfigurada("pasta_obras");
  const c = texto ? caminhoValido(texto) : null;
  if (!c) throw new ErroApp("Escolha o local da pasta da obra.");
  if (c.split("/")[0] !== proposto.split("/")[0]) throw new ErroApp(`A pasta da obra tem de ficar dentro de ${proposto.split("/")[0]}.`);
  return c;
}

export const listarPastas = async (caminho: string) => {
  const c = await localPermitido(caminho);
  return subpastas(await biblioteca(), c);
};

export type PastaPreparada = { drive: string; modeloId: string; destinoId: string; nome: string; link: string };

/** Confirma o local, a pasta-modelo e que a obra ainda não tem pasta nesse local. Não cria nada. */
export async function prepararPastaObra(local: string | null, codigo: string, nomeObra: string): Promise<PastaPreparada> {
  const destino = await localPermitido(local);
  const modelo = await pastaConfigurada("pasta_modelo_obra");
  if (`${destino}/`.startsWith(`${modelo}/`)) throw new ErroApp("Escolha um local fora da pasta-modelo.");
  const drive = await biblioteca();
  const [d, m, existentes] = await Promise.all([pasta(drive, destino), pasta(drive, modelo), subpastas(drive, destino)]);
  const repetida = existentes.find((n) => ePastaDaObra(n, codigo));
  if (repetida) throw new ErroApp(`Já existe a pasta «${repetida}» nesse local.`);
  const nome = nomePastaObra(codigo, nomeObra);
  return { drive, modeloId: m.id, destinoId: d.id, nome, link: `${d.webUrl}/${encodeURIComponent(nome)}` };
}

/** Copia a pasta-modelo, com subpastas e ficheiros. True se terminou; false se o SharePoint ainda está a copiar. */
export async function copiarPastaModelo(p: PastaPreparada): Promise<boolean> {
  const r = await graph(`/drives/${p.drive}/items/${p.modeloId}/copy`, { name: p.nome, parentReference: { driveId: p.drive, id: p.destinoId } });
  if (!r) throw new ErroApp("A pasta-modelo deixou de existir.");
  const estado = r.headers.get("location");
  if (!estado) return false;
  const fim = Date.now() + ESPERA_COPIA_MS;
  while (Date.now() < fim) {
    await new Promise((ok) => setTimeout(ok, 1000));
    // O endereço de acompanhamento é temporário e não leva o token. Uma falha a consultá-lo não quer dizer que a cópia falhou.
    const e = await pedir(estado).catch(() => null);
    if (!e) continue;
    if (e.status >= 300 && e.status < 400) return true;
    const s = (await e.json().catch(() => ({}))) as { status?: string; error?: { code?: string } };
    if (s.status === "completed") return true;
    if (s.status === "failed" || s.error) throw new ErroApp(`O SharePoint não copiou a pasta (${s.error?.code ?? "erro"}).`);
  }
  return false;
}

// ---------- Documentos de obras, empresas e trabalhadores ----------

export type DestinoDocumento =
  | { entidade: "obra"; codigo: string; pasta: string | null }
  | { entidade: "subempreiteiro"; empresa: string }
  | { entidade: "trabalhador"; nome: string; numero: string | null; empresa: string; propria: boolean };

/** Os trabalhadores da H2P estão um nível abaixo, dentro da pasta de cada grupo (H2P, ENIGMA). */
async function pastasDoTrabalhadorH2P(drive: string, nome: string) {
  const base = await pastaConfigurada("pasta_trabalhadores");
  const grupos = await subpastas(drive, base);
  const achadas = (await Promise.all(grupos.map(async (g) => {
    const p = acharPasta(await subpastas(drive, `${base}/${g}`), nome);
    return p && `${base}/${g}/${p}`;
  }))).filter((x) => x !== null);
  return { base, grupos, achadas };
}

/** Pastas que já existem para uma empresa ou trabalhador. Só leitura; quem chama confirma antes que a pessoa pode ver a ficha. */
export async function pastasExistentes(d: Exclude<DestinoDocumento, { entidade: "obra" }>): Promise<string[]> {
  const drive = await biblioteca();
  if (d.entidade === "trabalhador" && d.propria) return (await pastasDoTrabalhadorH2P(drive, d.nome)).achadas;
  const base = await pastaConfigurada("pasta_empresas");
  const empresa = acharPasta(await subpastas(drive, base), d.empresa);
  if (!empresa) return [];
  if (d.entidade === "subempreiteiro") return [`${base}/${empresa}`];
  const local = `${base}/${empresa}/Trabalhadores`;
  const p = acharPasta(await subpastas(drive, local, []), d.nome);
  return p ? [`${local}/${p}`] : [];
}

export type ObraPasta = { codigo: string; pasta: string | null };

/** Pasta de uma obra que já existe no SharePoint. */
async function pastaDaObra(drive: string, o: ObraPasta): Promise<string> {
  const local = await pastaConfigurada("pasta_obras");
  // O link da obra pode ainda ser o da pasta comercial do orçamento: só serve se estiver na pasta de topo das obras.
  const obra = o.pasta && caminhoNaBiblioteca(o.pasta);
  if (obra && obra.split("/")[0] === local.split("/")[0]) return obra;
  const nome = (await subpastas(drive, local)).find((n) => ePastaDaObra(n, o.codigo));
  if (!nome) throw new ErroApp(`Não encontrei a pasta da obra ${o.codigo} no SharePoint. Indique o link da pasta na ficha da obra.`);
  return `${local}/${nome}`;
}

/** Pasta onde fica um documento. Usa as pastas que já existem; a que faltar é criada pelo SharePoint ao enviar o ficheiro. */
async function pastaDoDocumento(drive: string, d: DestinoDocumento): Promise<string> {
  if (d.entidade === "obra") {
    const obra = await pastaDaObra(drive, d);
    const qas = (await subpastas(drive, obra)).find((n) => /^[\d._ -]*QAS$/i.test(n));
    if (!qas) return `${obra}/07.QAS/71_DOCUMENTAÇÃO`;
    const docs = (await subpastas(drive, `${obra}/${qas}`)).find((n) => /DOCUMENTA/i.test(n));
    return `${obra}/${qas}/${docs ?? "71_DOCUMENTAÇÃO"}`;
  }
  if (d.entidade === "trabalhador" && d.propria) {
    const { base, grupos, achadas } = await pastasDoTrabalhadorH2P(drive, d.nome);
    if (achadas.length > 1) throw new ErroApp(`Há mais do que uma pasta para ${d.nome}: ${achadas.map((a) => a.slice(base.length + 1)).join(" e ")}.`);
    return achadas[0] ?? `${base}/${grupos.find((g) => /^h2p$/i.test(g)) ?? "H2P"}/${nomeSeguro(d.numero ? `${d.numero}_${d.nome}` : d.nome)}`;
  }
  const base = await pastaConfigurada("pasta_empresas");
  const empresa = `${base}/${acharPasta(await subpastas(drive, base), d.empresa) ?? nomeSeguro(d.empresa)}`;
  if (d.entidade === "subempreiteiro") return `${empresa}/Empresa`;
  return `${empresa}/Trabalhadores/${acharPasta(await subpastas(drive, `${empresa}/Trabalhadores`, []), d.nome) ?? nomeSeguro(d.nome)}`;
}

/** Guarda um ficheiro novo numa pasta. Nunca substitui: se o nome já existir, o SharePoint acrescenta um número. */
async function enviarNovo(drive: string, pastaDestino: string, f: { nome: string; mime: string; dados: Buffer }): Promise<Item> {
  const caminho = caminhoValido(`${pastaDestino}/${nomeSeguro(f.nome)}`);
  if (!caminho) throw new ErroApp("O caminho da pasta é demasiado comprido ou tem caracteres que o SharePoint não aceita.");
  const i = await json<Item>(await graph(`${enderecoDe(drive, caminho)}:/content?@microsoft.graph.conflictBehavior=rename`, undefined, { dados: f.dados, mime: f.mime }));
  if (!i?.webUrl) throw new ErroApp("O SharePoint não guardou o ficheiro.");
  return i;
}

export async function guardarFicheiroDocumento(d: DestinoDocumento, f: { nome: string; mime: string; dados: Buffer }): Promise<{ link: string; nome: string }> {
  const drive = await biblioteca();
  const i = await enviarNovo(drive, await pastaDoDocumento(drive, d), f);
  return { link: i.webUrl, nome: i.name };
}

// ---------- Mapas comparativos e autos de subempreiteiros, dentro da pasta da obra ----------

/** Segue as pastas que já existem (reconhecidas pelo padrão); a partir da primeira que faltar, usa os nomes da pasta-modelo. */
async function descer(drive: string, inicio: string, passos: readonly { padrao: RegExp; nome: string }[]): Promise<string> {
  let c = inicio;
  for (const p of passos) c = `${c}/${(await subpastas(drive, c, [])).find((n) => p.padrao.test(n)) ?? p.nome}`;
  return c;
}

/** Pasta de cada família em 04_COMPRAS/41_MAPAS COMPARATIVOS. Devolve a função que diz a pasta de uma família. */
export async function pastasDosMapas(o: ObraPasta): Promise<(familia: string) => string> {
  const drive = await biblioteca();
  const base = await descer(drive, await pastaDaObra(drive, o), [
    { padrao: /^0?4[\d._ -]*COMPRAS$/i, nome: "04_COMPRAS" }, { padrao: /MAPAS? COMPARATIVOS?/i, nome: "41_MAPAS COMPARATIVOS" },
  ]);
  const existentes = await subpastas(drive, base, []);
  return (familia) => `${base}/${existentes.find((n) => n.trim().toUpperCase() === familia.toUpperCase()) ?? familia}`;
}

/** Pasta de um auto: 03_AUTOS_MEDIÇÃO/32_SUBEMPREITEIROS/<mês>/<subempreiteiro>. */
export async function pastaDoAuto(o: ObraPasta, mes: string, empresa: string): Promise<string> {
  const drive = await biblioteca();
  const base = await descer(drive, await pastaDaObra(drive, o), [
    { padrao: /^0?3[\d._ -]*AUTOS/i, nome: "03_AUTOS_MEDIÇÃO" }, { padrao: /SUBEMPREITEIRO/i, nome: "32_SUBEMPREITEIROS" },
  ]);
  return `${base}/${nomeSeguro(mes)}/${nomeSeguro(empresa)}`;
}

export async function arquivarFicheiro(pastaDestino: string, f: { nome: string; mime: string; dados: Buffer }): Promise<{ link: string; nome: string }> {
  const i = await enviarNovo(await biblioteca(), pastaDestino, f);
  return { link: i.webUrl, nome: i.name };
}

const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
type ItemFicheiro = Item & { file?: object; lastModifiedBy?: { user?: { email?: string } } };

/**
 * Cria ou substitui um Excel feito pela app. Se alguém o alterou à mão, só substitui com `forcar`.
 * Sem `id` (ainda não se sabe qual é o ficheiro), `adotar` aproveita um com o mesmo nome feito pela app;
 * um ficheiro posto lá por uma pessoa nunca é substituído (o novo fica com um número no fim).
 */
export async function guardarExcel(e: { id: string | null; pasta: string; nome: string; dados: Buffer; forcar?: boolean; adotar?: boolean }): Promise<{ id: string; link: string }> {
  const drive = await biblioteca();
  const campos = "$select=id,name,webUrl,file,lastModifiedBy";
  const ficheiro = { dados: e.dados, mime: MIME_XLSX };
  const caminho = caminhoValido(`${e.pasta}/${nomeSeguro(e.nome)}`);
  if (!caminho) throw new ErroApp("O caminho da pasta é demasiado comprido ou tem caracteres que o SharePoint não aceita.");
  const dela = e.id ? await json<ItemFicheiro>(await graph(`/drives/${drive}/items/${encodeURIComponent(e.id)}?${campos}`)) : null;
  const atual = dela ?? (e.adotar ? await json<ItemFicheiro>(await graph(`${enderecoDe(drive, caminho)}?${campos}`)) : null);
  // As alterações feitas pela app não têm o email de uma pessoa.
  const alterado = !!atual?.lastModifiedBy?.user?.email;
  if (dela && alterado && !e.forcar) throw new ErroApp("O Excel foi alterado à mão no SharePoint, por isso não o substituí.");
  if (atual?.file && (dela || !alterado)) {
    const i = await json<Item>(await graph(`/drives/${drive}/items/${encodeURIComponent(atual.id)}/content`, undefined, ficheiro));
    if (i?.webUrl) return { id: i.id, link: i.webUrl };
  }
  const i = await enviarNovo(drive, e.pasta, { ...ficheiro, nome: e.nome });
  return { id: i.id, link: i.webUrl };
}
