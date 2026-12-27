import "server-only";
import { caminhoNaBiblioteca, linkDaPasta } from "@/lib/sharepoint";
import { codigoMae, pastasDaMatricula, pastasDeArrumo, pastasDoCodigo } from "@/lib/pastas";
import { existePasta, nomesSubpastas, pastasExistentes, sharepointConfigurado } from "./sharepoint";
import { CONFIGURACOES, lerConfiguracao } from "./tabelas";

// Pastas do site GESTAO por menu (BACKOFFICE > Configurações) e a pasta de cada registo dentro delas.
// Procura-se na altura de abrir: as pastas dos orçamentos mudam de nome com o estado, e um link guardado deixava de servir.

export type ChavePasta = Extract<keyof typeof CONFIGURACOES, `pasta_${string}`>;

/** Caminho configurado para o menu ou, se estiver vazio, o proposto. */
export async function pastaDoMenu(chave: ChavePasta): Promise<string> {
  const { padrao } = CONFIGURACOES[chave];
  return caminhoNaBiblioteca((await lerConfiguracao(chave)) || padrao) ?? padrao;
}

/** Endereço da pasta do menu; null enquanto a ligação ao SharePoint não estiver configurada. */
export const linkDoMenu = async (chave: ChavePasta) => ((await sharepointConfigurado()) ? linkDaPasta(await pastaDoMenu(chave)) : null);

export type PastaEncontrada = { nome: string; link: string };
const encontrada = (caminho: string): PastaEncontrada => ({ nome: caminho.split("/").pop()!, link: linkDaPasta(caminho) });

/** Pastas do registo dentro da pasta do menu. Nenhuma, uma, ou várias quando o código se repete. */
export async function procurarPastas(chave: ChavePasta, codigo: string): Promise<PastaEncontrada[]> {
  const base = await pastaDoMenu(chave);
  const nomes = await nomesSubpastas(base);
  const em = (local: string, ns: string[]) => ns.map((n) => encontrada(`${local}/${n}`));
  if (chave === "pasta_viaturas") return em(base, pastasDaMatricula(nomes, codigo));

  const diretas = pastasDoCodigo(nomes, codigo);
  if (diretas.length) return em(base, diretas);
  // As obras IE016.x estão dentro da pasta da IE016.
  const mae = codigoMae(codigo);
  const locais = [...(mae ? pastasDoCodigo(nomes, mae) : []), ...pastasDeArrumo(nomes, codigo)];
  const dentro = await Promise.all(locais.map(async (l) => em(`${base}/${l}`, pastasDoCodigo(await nomesSubpastas(`${base}/${l}`), codigo))));
  return dentro.flat();
}

/** Pasta da empresa ou do trabalhador, pelo nome. */
export const pastasDaPessoa = async (d: Parameters<typeof pastasExistentes>[0]): Promise<PastaEncontrada[]> => (await pastasExistentes(d)).map(encontrada);

/** Um link guardado à mão vale enquanto a pasta existir. Os links de partilha não dizem o caminho: aceitam-se como estão. */
export async function linkGuardadoServe(link: string): Promise<boolean> {
  const c = caminhoNaBiblioteca(link);
  return c ? existePasta(c) : true;
}
