import "server-only";
import { sql } from "@/lib/db";
import { CONFIGURACOES, type ChaveConfig } from "@/lib/dados/tabelas";
import { empresaImpressao, type EmpresaImpressao } from "@/lib/impressao";

export type DadosImpressao = {
  empresa: EmpresaImpressao; email: string; capital: string; alvara: string; certificacoes: string; emailFaturas: string;
  entidade: { codigo: string | null; nome: string; nif: string | null; morada: string | null; codigo_postal: string | null; localidade: string | null } | null;
  responsavel_telefone: string | null;
  /** Números das requisições de onde vieram as linhas. */
  requisicoes: string[];
};

const CHAVES = ["impressao_email", "impressao_capital", "impressao_alvara", "impressao_certificacoes", "impressao_email_faturas"] as const satisfies readonly ChaveConfig[];

type DadosEmpresa = Omit<DadosImpressao, "entidade" | "responsavel_telefone" | "requisicoes">;
/** Dados da H2P que aparecem em todas as folhas impressas. */
export async function dadosEmpresa(): Promise<DadosEmpresa> {
  const [[e], cfg] = await Promise.all([
    sql<EmpresaImpressao[]>`select nome, nif, morada, codigo_postal, localidade from empresas where e_propria`,
    sql<{ chave: string; valor: string | null }[]>`select chave, valor from configuracoes where chave in ${sql([...CHAVES])}`,
  ]);
  const ler = (k: (typeof CHAVES)[number]) => cfg.find((c) => c.chave === k)?.valor || CONFIGURACOES[k].padrao;
  return {
    empresa: empresaImpressao(e ?? null), email: ler("impressao_email"), capital: ler("impressao_capital"), alvara: ler("impressao_alvara"),
    certificacoes: ler("impressao_certificacoes"), emailFaturas: ler("impressao_email_faturas"),
  };
}

/** O que a folha precisa além do documento, já verificado com obterDoc. */
export async function dadosImpressao(documentoId: string): Promise<DadosImpressao> {
  const [[r], empresa] = await Promise.all([
    sql<Pick<DadosImpressao, "entidade" | "responsavel_telefone" | "requisicoes">[]>`
      select case when p.id is not null then json_build_object('codigo', p.codigo_erp, 'nome', p.nome, 'nif', p.nif, 'morada', p.morada, 'codigo_postal', p.codigo_postal, 'localidade', p.localidade)
                  when cl.id is not null then json_build_object('codigo', null, 'nome', cl.nome, 'nif', cl.nif, 'morada', cl.morada, 'codigo_postal', cl.codigo_postal, 'localidade', cl.localidade)
             end as entidade,
             c.telefone as responsavel_telefone,
             array(select distinct coalesce(oc.codigo, 'DOC') || ' ' || os.nome || '/' || lpad(od.numero::text, 4, '0')
                     from documentos_linhas l join documentos_linhas_ligacoes g on g.linha_destino_id = l.id
                     join documentos_linhas ol on ol.id = g.linha_origem_id join documentos od on od.id = ol.documento_id
                     join conf_documentos oc on oc.id = od.tipo_documento_id join series os on os.id = od.serie_id
                    where l.documento_id = d.id and oc.natureza = 'requisicao' order by 1) as requisicoes
        from documentos d
        left join fornecedores p on p.id = d.fornecedor_id left join empresas cl on cl.id = d.cliente_id
        left join colaboradores c on c.id = d.responsavel_id
       where d.id = ${documentoId}`,
    dadosEmpresa(),
  ]);
  return { ...empresa, ...r };
}
