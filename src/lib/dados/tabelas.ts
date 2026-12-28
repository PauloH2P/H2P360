import "server-only";
import { sql } from "@/lib/db";
import { ErroApp } from "./erros";
import { eUuid } from "./colaboradores";
import type { FiltroEstado } from "./compras";

// Tabelas auxiliares do ficheiro H2P360_modulos_tabelas.md (migração 0017).

// ---------- Unidades de medida ----------

export type Unidade = { codigo: string; designacao: string; n_artigos: number };
export const listarUnidades = () => sql<Unidade[]>`
  select u.codigo, u.designacao, (select count(*)::int from artigos a where a.unidade = u.codigo) as n_artigos
    from unidades_medida u order by u.codigo`;
export const codigosUnidades = async () => (await sql<{ codigo: string }[]>`select codigo from unidades_medida order by codigo`).map((u) => u.codigo);

export async function guardarUnidadeBD(d: { codigo: string; designacao: string }) {
  await sql`insert into unidades_medida ${sql(d)} on conflict (codigo) do update set designacao = excluded.designacao`;
}
export async function apagarUnidadeBD(codigo: string) {
  const r = await sql`delete from unidades_medida where codigo = ${codigo}`;
  if (!r.count) throw new ErroApp("Unidade não encontrada.");
}

// ---------- Moradas de carga/descarga ----------

export type Morada = {
  id: string; descricao: string; morada: string | null; localidade: string | null; codigo_postal: string | null; distrito: string | null;
  contacto: string | null; telemovel: string | null; email: string | null; codigo_pais: string; pais: string; observacoes: string | null;
  obra_id: string | null; obra_codigo: string | null; ativo: boolean;
};
export type DadosMorada = Omit<Morada, "id" | "obra_codigo">;

export async function listarMoradas(f: { q?: string; estado?: FiltroEstado; obraId?: string }) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const estado = f.estado ?? "ativos";
  return sql<Morada[]>`
    select m.*, o.codigo as obra_codigo
      from moradas_carga_descarga m left join obras o on o.id = m.obra_id
     where true
       ${estado === "ativos" ? sql`and m.ativo` : estado === "inativos" ? sql`and not m.ativo` : sql``}
       ${q ? sql`and (m.descricao ilike ${q} or m.morada ilike ${q} or m.localidade ilike ${q} or m.contacto ilike ${q} or o.codigo ilike ${q})` : sql``}
       ${f.obraId ? sql`and m.obra_id = ${f.obraId}` : sql``}
     order by m.ativo desc, m.descricao limit 1000`;
}

export async function obterMorada(id: string): Promise<Morada | null> {
  if (!eUuid(id)) return null;
  const [m] = await sql<Morada[]>`select m.*, o.codigo as obra_codigo from moradas_carga_descarga m left join obras o on o.id = m.obra_id where m.id = ${id}`;
  return m ?? null;
}

export async function guardarMoradaBD(id: string | null, d: DadosMorada): Promise<string> {
  if (id) {
    const r = await sql`update moradas_carga_descarga set ${sql(d)} where id = ${id}`;
    if (!r.count) throw new ErroApp("Morada não encontrada.");
    return id;
  }
  const [r] = await sql<{ id: string }[]>`insert into moradas_carga_descarga ${sql(d)} returning id`;
  return r.id;
}

// ---------- Configurações ----------

const PASTAS = "Pastas no SharePoint, por menu";
const IMPRESSAO = "Impressão de documentos";
const LIGACAO = "Ligação ao SharePoint · Microsoft 365";

/** Chaves conhecidas. As pastas são caminhos do site GESTAO; vazio usa o proposto (padrao), tal como nos textos de impressão. Os segredos guardam-se mas nunca são lidos para o browser: só se sabe se estão definidos. */
export const CONFIGURACOES = {
  impressao_email: { seccao: IMPRESSAO, rotulo: "Email da empresa", segredo: false, padrao: "geral@h2p.pt",
    ajuda: "Aparece por baixo da morada. O nome, o NIF e a morada vêm da ficha da H2P em Empresas." },
  impressao_capital: { seccao: IMPRESSAO, rotulo: "Capital social", segredo: false, padrao: "210 000,00 €", ajuda: "Aparece como «CS: …»." },
  impressao_alvara: { seccao: IMPRESSAO, rotulo: "Alvará", segredo: false, padrao: "Alvará nº 103001 - PUB", ajuda: "Linha completa, tal como sai impressa." },
  impressao_certificacoes: { seccao: IMPRESSAO, rotulo: "Certificações", segredo: false, padrao: "Certificação pela IMPIC, DGEG, ITED, ANPC e PSP",
    ajuda: "Linha completa, tal como sai impressa." },
  impressao_email_faturas: { seccao: IMPRESSAO, rotulo: "Email para receber faturas", segredo: false, padrao: "financeiro@h2p.pt",
    ajuda: "Usado no aviso a vermelho das encomendas a fornecedores." },
  pasta_orcamentos: { seccao: PASTAS, rotulo: "COMERCIAL › Orçamentos", segredo: false, padrao: "1_COMERCIAL/1.1 - ORÇAMENTOS",
    ajuda: "Uma pasta por orçamento, com o número no início do nome. Também procura dentro de H2P_1-250, H2P_251-500, etc." },
  pasta_modelo_orcamento: { seccao: PASTAS, rotulo: "COMERCIAL › Orçamentos: pasta-modelo", segredo: false, padrao: "",
    ajuda: "Copiada para cada orçamento novo. Vazio: usa a primeira pasta H2P99999 - ORÇ - XXXXXX que encontrar nos Orçamentos." },
  pasta_obras: { seccao: PASTAS, rotulo: "PRODUÇÃO › Obras", segredo: false, padrao: "2_PRODUCAO/2.1_IE",
    ajuda: "Uma pasta por obra, com o código no início do nome. É também o local proposto para a pasta de uma obra nova." },
  pasta_modelo_obra: { seccao: PASTAS, rotulo: "PRODUÇÃO › Obras: pasta-modelo", segredo: false, padrao: "2_PRODUCAO/2.1_IE/IE000 - NOME OBRA",
    ajuda: "Copiada para cada obra nova, com subpastas e ficheiros." },
  pasta_qas: { seccao: PASTAS, rotulo: "QAS › Documentação das obras", segredo: false, padrao: "3_QAS/3.5_OBRAS",
    ajuda: "Uma pasta por obra, com o código no início do nome. Também procura dentro de 1_Fechadas." },
  pasta_empresas: { seccao: PASTAS, rotulo: "QAS › Empresas (subempreiteiros)", segredo: false, padrao: "3_QAS/3.4_SUBEMPREITEIROS",
    ajuda: "Uma pasta por empresa, com Empresa e Trabalhadores lá dentro." },
  pasta_trabalhadores: { seccao: PASTAS, rotulo: "QAS › Trabalhadores da H2P", segredo: false, padrao: "3_QAS/3.2_RH/322_TRABALHADORES",
    ajuda: "Uma pasta por trabalhador, dentro das subpastas do grupo (H2P, ENIGMA)." },
  pasta_viaturas: { seccao: PASTAS, rotulo: "QAS › Viaturas", segredo: false, padrao: "3_QAS/3.7_VIATURAS",
    ajuda: "Uma pasta por viatura, com a matrícula no nome." },
  pasta_ferramentas: { seccao: PASTAS, rotulo: "QAS › Ferramentas", segredo: false, padrao: "3_QAS/3.8_EQUIPAMENTOS",
    ajuda: "As pastas são por modelo e não por ferramenta: a app abre a pasta geral, a partir da lista." },
  m365_tenant_id: { seccao: LIGACAO, rotulo: "ID do inquilino (tenant)", segredo: false,
    ajuda: "«Directory (tenant) ID» da aplicação registada no Microsoft Entra." },
  m365_client_id: { seccao: LIGACAO, rotulo: "ID da aplicação (client)", segredo: false,
    ajuda: "«Application (client) ID» da mesma aplicação." },
  m365_client_secret: { seccao: LIGACAO, rotulo: "Segredo da aplicação", segredo: true,
    ajuda: "O valor (Value) do segredo, não o ID. Fica guardado e não volta a ser mostrado." },
  nifpt_api_key: { seccao: "Consulta de empresas · NIF.PT", rotulo: "Chave de acesso NIF.PT", segredo: true,
    ajuda: "Usada para preencher os dados de uma empresa a partir do NIF. Fica guardada e não volta a ser mostrada." },
  anthropic_api_key: { seccao: "Leitura automática de documentos · Claude", rotulo: "Chave da API do Claude", segredo: true,
    ajuda: "Usada em Documentos para ler propostas, guias e faturas (PDF, foto ou Excel) e preencher as linhas. Criada em platform.claude.com. Fica guardada e não volta a ser mostrada." },
  toconline_client_id: { seccao: "Guias de transporte · TOConline", rotulo: "client_id", segredo: false,
    ajuda: "Em TOConline: Empresa > Configurações > Dados API." },
  toconline_client_secret: { seccao: "Guias de transporte · TOConline", rotulo: "client_secret", segredo: true,
    ajuda: "Do mesmo ecrã. Fica guardado e não volta a ser mostrado." },
  toconline_oauth_url: { seccao: "Guias de transporte · TOConline", rotulo: "Endereço OAuth (OAUTH_URL)", segredo: false,
    ajuda: "Do mesmo ecrã. Começa por https:// e é de toconline.pt." },
  toconline_api_url: { seccao: "Guias de transporte · TOConline", rotulo: "Endereço da API (API_URL)", segredo: false,
    ajuda: "Do mesmo ecrã. Começa por https:// e é de toconline.pt." },
} as const;
export type ChaveConfig = keyof typeof CONFIGURACOES;
export const eChaveConfig = (v: unknown): v is ChaveConfig => typeof v === "string" && v in CONFIGURACOES;

/** Para o ecrã: valor dos não secretos; dos secretos só se está definido. */
export async function lerConfiguracoesEcra() {
  const r = await sql<{ chave: string; valor: string | null; segredo: boolean; atualizado_em: string; autor: string | null }[]>`
    select c.chave, c.valor, c.segredo, c.atualizado_em, a.nome as autor
      from configuracoes c left join colaboradores a on a.id = c.atualizado_por`;
  return (Object.keys(CONFIGURACOES) as ChaveConfig[]).map((chave) => {
    const l = r.find((x) => x.chave === chave);
    const c = CONFIGURACOES[chave];
    const segredo = c.segredo;
    return { chave, ...c, valor: segredo ? null : l?.valor ?? ("padrao" in c ? c.padrao : null), definido: !!l?.valor,
      atualizado_em: l?.valor ? l.atualizado_em : null, autor: l?.valor ? l.autor : null };
  });
}

/** Só no servidor (ex.: chamada à API NIF.PT). */
export async function lerConfiguracao(chave: ChaveConfig): Promise<string | null> {
  const [r] = await sql<{ valor: string | null }[]>`select valor from configuracoes where chave = ${chave}`;
  return r?.valor ?? null;
}

export async function guardarConfiguracaoBD(chave: ChaveConfig, valor: string | null, autor: string) {
  await sql`insert into configuracoes (chave, valor, segredo, atualizado_em, atualizado_por)
            values (${chave}, ${valor}, ${CONFIGURACOES[chave].segredo}, now(), ${autor})
            on conflict (chave) do update set valor = excluded.valor, atualizado_em = now(), atualizado_por = excluded.atualizado_por`;
}
