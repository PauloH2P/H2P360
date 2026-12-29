// Que ficheiros recebidos são o mapa de quantidades. Serve o browser e o servidor.

const NOME_MAPA = /MQT|MTQ|Mapa|Quantidades|Medi[çc]|^SP_/i;
const NOME_ITED = /ITED|TELECOM/i;
export const eIted = (nome: string) => NOME_ITED.test(nome);
const eExcel = (n: string) => /\.xls[xm]?$/i.test(n) && !n.startsWith("~$");
/** Qual dos ficheiros recebidos é o mapa. Dois ficheiros, um deles de ITED, são lidos juntos. Lista vazia: tem de ser a pessoa a dizer. */
export function escolherMapas(nomes: readonly string[]): string[] {
  const excel = nomes.filter(eExcel);
  const mapas = excel.length === 1 ? excel : excel.filter((n) => NOME_MAPA.test(n));
  if (mapas.length === 1) return mapas;
  const ited = mapas.filter((n) => NOME_ITED.test(n)), ele = mapas.filter((n) => !NOME_ITED.test(n));
  return mapas.length === 2 && ited.length === 1 ? [ele[0], ited[0]] : [];
}
export const ficheirosExcel = (nomes: readonly string[]) => nomes.filter(eExcel);
