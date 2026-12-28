import "server-only";
import { sql } from "@/lib/db";
import { nomeExcelAuto, mesDoAuto, pastaDoMes } from "@/lib/autos-horas";
import { excelAuto } from "@/lib/excel-auto";
import { eMapaMO, excelMapa, nomeExcelMapa } from "@/lib/excel-mapa";
import { ErroApp, mensagemErro } from "./erros";
import { autoParaExcel, obterAuto } from "./autos-horas";
import { linhasMapa, obterMapa, propostasMapa } from "./mapas";
import { arquivarFicheiro, guardarExcel, pastaDoAuto, pastasDosMapas, sharepointConfigurado, type ObraPasta } from "./sharepoint";

// Excel dos mapas comparativos e dos autos de subempreiteiros, na pasta da obra no SharePoint.
// O que fica na app vale sempre: se o SharePoint falhar, o motivo fica guardado no registo e a atualização pode repetir-se.

export type Ficheiro = { nome: string; mime: string; dados: Buffer };
const EM_PARALELO = 4;

async function obraDe(tabela: "mapas" | "autos_horas", id: string): Promise<ObraPasta> {
  const [o] = await sql<ObraPasta[]>`select o.codigo, o.pasta_sharepoint as pasta from ${sql(tabela)} x join obras o on o.id = x.obra_id where x.id = ${id}`;
  if (!o) throw new ErroApp("Registo não encontrado.");
  return o;
}

/** Faz a atualização e guarda o resultado no registo. Devolve a mensagem de erro, ou null se correu bem. */
async function atualizar(tabela: "mapas" | "autos_horas", id: string, fn: (excelId: string | null) => Promise<{ id: string; link: string }>): Promise<string | null> {
  try {
    const [x] = await sql<{ excel_id: string | null }[]>`select excel_id from ${sql(tabela)} where id = ${id}`;
    if (!x) return null;
    const e = await fn(x.excel_id);
    await sql`update ${sql(tabela)} set excel_id = ${e.id}, excel_link = ${e.link}, excel_em = now(), excel_erro = null where id = ${id}`;
    return null;
  } catch (e) {
    const erro = mensagemErro(e);
    await sql`update ${sql(tabela)} set excel_erro = ${erro.slice(0, 500)} where id = ${id}`;
    return erro;
  }
}

/** A pasta dos mapas de mão de obra é a MO; a dos outros é a da família. */
const pastaFamilia = (m: { tipo: string; familia: string }) => (eMapaMO(m) ? "MO" : m.familia);

/** Cria ou atualiza o Excel de mapas da mesma obra. Devolve o primeiro erro, se houver. */
export async function atualizarExcelMapas(ids: string[], forcar = false): Promise<string | null> {
  if (!ids.length || !(await sharepointConfigurado())) return null;
  const pastas = obraDe("mapas", ids[0]).then(pastasDosMapas);
  pastas.catch(() => {}); // o erro é tratado em cada mapa
  const um = (id: string) => atualizar("mapas", id, async (excelId) => {
    const [m, linhas, propostas, pasta] = await Promise.all([obterMapa(id), linhasMapa(id), propostasMapa(id), pastas]);
    if (!m) throw new ErroApp("Mapa não encontrado.");
    return guardarExcel({ id: excelId, pasta: pasta(pastaFamilia(m)), nome: `${nomeExcelMapa(m)}.xlsx`, dados: await excelMapa(m, linhas, propostas), forcar, adotar: true });
  });
  // O primeiro vai sozinho: se faltar a pasta dos mapas, é ele que a cria.
  const erros = [await um(ids[0])];
  const fila = ids.slice(1);
  await Promise.all(Array.from({ length: EM_PARALELO }, async () => { for (let id = fila.shift(); id; id = fila.shift()) erros.push(await um(id)); }));
  return erros.find((e) => e !== null) ?? null;
}

/** Arquiva a proposta recebida na pasta da família do mapa. */
export async function arquivarProposta(mapaId: string, fornecedor: string, f: Ficheiro) {
  const [m, pasta] = await Promise.all([obterMapa(mapaId), obraDe("mapas", mapaId).then(pastasDosMapas)]);
  if (!m) throw new ErroApp("Mapa não encontrado.");
  return arquivarFicheiro(pasta(pastaFamilia(m)), { ...f, nome: `${fornecedor} - ${f.nome}` });
}

export async function atualizarExcelAuto(id: string, forcar = false): Promise<string | null> {
  if (!(await sharepointConfigurado())) return null;
  return atualizar("autos_horas", id, async (excelId) => {
    const [a, o] = await Promise.all([autoParaExcel(id), obraDe("autos_horas", id)]);
    return guardarExcel({ id: excelId, pasta: await pastaDoAuto(o, pastaDoMes(mesDoAuto(a.inicio, a.fim)), a.empresa), nome: `${nomeExcelAuto(a)}.xlsx`, dados: await excelAuto(a), forcar });
  });
}

/** Arquiva o mapa de horas enviado pelo subempreiteiro, ao lado do Excel do auto. */
export async function arquivarMapaHoras(id: string, f: Ficheiro) {
  const [a, o] = await Promise.all([obterAuto(id), obraDe("autos_horas", id)]);
  if (!a) throw new ErroApp("Auto não encontrado.");
  return arquivarFicheiro(await pastaDoAuto(o, pastaDoMes(mesDoAuto(a.inicio, a.fim)), a.empresa), f);
}
