import "server-only";
import { lerLivro } from "@/lib/orcamento/livro";
import { type Folha, type Mqt, type ResumoMqt, juntarIted, lerMqt, resumir, temMapa } from "@/lib/orcamento/mqt";
import { eIted, escolherMapas, ficheirosExcel } from "@/lib/orcamento/nomes";
import { ErroSecos, preencherSecos } from "@/lib/orcamento/secos";
import { PASTA_CONSULTA, PASTA_PROCESSO, obrasRepetidas } from "@/lib/pedido-orcamento";
import { caminhoNaBiblioteca } from "@/lib/sharepoint";
import { listarOrcamentos } from "./comercial";
import { ErroApp } from "./erros";
import { pastaDoMenu, procurarPastas } from "./pastas";
import { type FicheiroSp, ficheirosDaPasta, lerFicheiroSp, nomesSubpastas, sharepointConfigurado, substituirFicheiro } from "./sharepoint";

// Mapa de quantidades do cliente → folha Orç_SECOS do Excel de 02_Processo, com as siglas preenchidas. O que a skill "orcamento-h2p" faz no computador.

const MAX_MAPA = 25 * 1024 * 1024, MAX_PROCESSO = 40 * 1024 * 1024;
/** Quantos ficheiros se abrem para descobrir qual é o mapa, quando o nome não chega. */
const MAX_ABRIR = 6;

export type RespostaMapa =
  | { ok: true; ficheiros: string[]; excel: string; link: string; de: number; ate: number; inseridas: number; resumo: ResumoMqt }
  | { escolher: string[]; motivo: string }
  | { erro: string };

/** Pasta do orçamento no SharePoint, pelo número. */
export async function caminhoDoOrcamento(numero: string): Promise<string> {
  const pastas = await procurarPastas("pasta_orcamentos", numero);
  if (!pastas.length) throw new ErroApp(`A pasta de ${numero} ainda não existe no SharePoint.`);
  if (pastas.length > 1) throw new ErroApp(`Há mais de uma pasta para ${numero} no SharePoint.`);
  return caminhoNaBiblioteca(pastas[0].link)!;
}

async function abrir(f: FicheiroSp): Promise<Folha[]> {
  const dados = await lerFicheiroSp(f, MAX_MAPA);
  try { return lerLivro(dados); } catch (e) {
    console.error("[mapa] Excel não lido:", e instanceof Error ? e.message : "erro");
    throw new ErroApp(`Não consegui ler «${f.nome}». Pode estar protegido com password: abra-o, guarde-o como .xlsx na mesma pasta e tente outra vez.`);
  }
}

export async function preencherMapa(numero: string, escolhidos: readonly string[]): Promise<RespostaMapa> {
  const pasta = await caminhoDoOrcamento(numero);
  const [recebidos, processo] = await Promise.all([ficheirosDaPasta(`${pasta}/${PASTA_CONSULTA}`), ficheirosDaPasta(`${pasta}/${PASTA_PROCESSO}`)]);
  const alvos = processo.filter((f) => /\.xls[xm]$/i.test(f.nome) && !f.nome.startsWith("~$"));
  if (!alvos.length) throw new ErroApp(`Não há nenhum Excel em ${PASTA_PROCESSO}.`);
  if (alvos.length > 1) throw new ErroApp(`Há mais de um Excel em ${PASTA_PROCESSO}. Deixe lá só o da orçamentação.`);

  const excel = ficheirosExcel(recebidos.map((f) => f.nome));
  if (!excel.length) throw new ErroApp(`Não há nenhum Excel em ${PASTA_CONSULTA}. Se o mapa de quantidades vier num ZIP ou num link, ponha-o nessa pasta e tente outra vez.`);
  if (escolhidos.some((n) => !excel.includes(n))) throw new ErroApp("Esse ficheiro já não está na pasta.");
  const livros = new Map<string, Folha[]>();
  const abrirNome = async (n: string) => { const l = livros.get(n) ?? await abrir(recebidos.find((f) => f.nome === n)!); livros.set(n, l); return l; };
  let nomes = escolhidos.length ? [...escolhidos] : escolherMapas(excel);
  if (!nomes.length && excel.length <= MAX_ABRIR) {
    // o nome não chega: serve o único que tiver as colunas de um mapa
    const com: string[] = [];
    for (const n of excel) if (await abrirNome(n).then(temMapa, () => false)) com.push(n);
    if (com.length === 1) nomes = com;
  }
  if (!nomes.length) return { escolher: excel, motivo: "Há mais do que um Excel na pasta. Diga qual é o mapa de quantidades." };

  const mapas: { nome: string; m: Mqt }[] = [];
  for (const n of nomes) {
    const ited = nomes.length > 1 && eIted(n);
    const m = lerMqt(await abrirNome(n), ited ? "ITED" : "");
    if (!m) {
      const motivo = `«${n}» não tem as colunas Descrição, Unidade e Quantidade.`;
      if (excel.length > 1 && !escolhidos.length) return { escolher: excel, motivo: `${motivo} Diga qual é o mapa de quantidades.` };
      throw new ErroApp(`${motivo} O mapa tem de ser copiado à mão.`);
    }
    mapas.push({ nome: n, m });
  }
  if (mapas.length > 2 || (mapas.length === 2 && !eIted(mapas[1].nome))) throw new ErroApp("Só sei juntar dois mapas quando o segundo é o de ITED.");
  const linhas = mapas.length === 2 ? juntarIted(mapas[0].m, mapas[1].m) : mapas[0].m.linhas;

  const f = alvos[0];
  let e;
  try { e = preencherSecos(await lerFicheiroSp(f, MAX_PROCESSO), linhas); } catch (x) {
    if (x instanceof ErroApp) throw x;
    if (x instanceof ErroSecos) throw new ErroApp(x.message);
    console.error("[mapa] Orç_SECOS:", x instanceof Error ? x.message : "erro");
    throw new ErroApp(`Não consegui preencher «${f.nome}».`);
  }
  await substituirFicheiro(f, e.dados);
  return { ok: true, ficheiros: nomes, excel: f.nome, link: f.link, de: e.de, ate: e.ate, inseridas: e.inseridas, resumo: resumir(linhas) };
}

/** Procura o mesmo nome de obra nos orçamentos da app e nas pastas do SharePoint, incluindo as de arquivo. */
export async function procurarRepetidos(numero: string, nome: string) {
  const nomes = (await listarOrcamentos()).filter((o) => o.numero !== numero).map((o) => `${o.numero} - ${o.nome}`);
  if (await sharepointConfigurado()) {
    const base = await pastaDoMenu("pasta_orcamentos");
    const pastas = await nomesSubpastas(base);
    const arrumo = pastas.filter((p) => /^H2P_/i.test(p));
    nomes.push(...pastas, ...(await Promise.all(arrumo.map((a) => nomesSubpastas(`${base}/${a}`)))).flat());
  }
  // o mesmo orçamento aparece na app e no SharePoint: mostra-se uma vez
  const vistos = new Set<string>();
  const unicos = (l: string[]) => l.filter((n) => { const c = /^\s*(H2P\s*\d+(?:\.\d+)?)/i.exec(n)![1].toUpperCase(); if (vistos.has(c)) return false; vistos.add(c); return true; });
  const r = obrasRepetidas(nome, nomes);
  return { iguais: unicos(r.iguais), parecidos: unicos(r.parecidos).slice(0, 8) };
}
