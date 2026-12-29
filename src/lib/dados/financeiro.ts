import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import { arred2, numeroFatura, type Contabilidade, type ContratoXls, type FaturaLida, type LinhaAuto, type LinhaContratoXls, type TipoAuto, dataEnvio } from "@/lib/financeiro";
import { ErroApp } from "./erros";
import { eUuid } from "./colaboradores";
import { prefixo } from "./docs";
import { valorComTM } from "./trabalhos-mais";

type Tx = Parameters<Parameters<typeof sql.begin>[1]>[0];

// ---------- Autos ----------

export type Auto = {
  id: string; obra_id: string; obra: string; obra_nome: string; tipo: TipoAuto; numero: number; mes: string; valor_enviado: number; data_envio: string | null;
  valor_aprovado: number | null; data_aprovacao: string | null; n_fatura: string | null; notas: string | null; n_linhas: number;
  /** Fatura de venda com esse número, se já veio do TOConline ou dos centros de custo. */
  fatura_valor: number | null; fatura_data: string | null; fatura_anulada: boolean | null;
};

export const listarAutos = (f: { id?: string; ano?: number; obraId?: string }) => sql<Auto[]>`
  select a.id, a.obra_id, o.codigo as obra, o.nome as obra_nome, a.tipo, a.numero, to_char(a.mes, 'YYYY-MM') as mes, a.valor_enviado::float8 as valor_enviado, a.data_envio,
         a.valor_aprovado::float8 as valor_aprovado, a.data_aprovacao, a.n_fatura, a.notas, (select count(*)::int from auto_linhas l where l.auto_id = a.id) as n_linhas,
         f.total_liquido::float8 as fatura_valor, f.data as fatura_data, f.anulada as fatura_anulada
    from autos a join obras o on o.id = a.obra_id left join faturas_venda f on f.numero = a.n_fatura
   where true ${f.id ? sql`and a.id = ${f.id}` : sql``} ${f.ano ? sql`and extract(year from a.mes) = ${f.ano}` : sql``} ${f.obraId ? sql`and a.obra_id = ${f.obraId}` : sql``}
   order by a.mes desc, o.codigo, a.tipo, a.numero desc`;
export const obterAuto = async (id: string) => (eUuid(id) ? (await listarAutos({ id }))[0] ?? null : null);

export type DadosAuto = {
  obra_id: string; tipo: TipoAuto; numero: number; mes: string; valor_enviado: number | null; data_envio: string | null; valor_aprovado: number | null;
  data_aprovacao: string | null; n_fatura: string | null; notas: string | null;
};

/** O valor de um auto com linhas vem das quantidades; sem linhas é o que for escrito. */
export async function guardarAutoBD(id: string | null, d: DadosAuto, por: string): Promise<string> {
  const { valor_enviado, ...resto } = { ...d, n_fatura: numeroFatura(d.n_fatura) };
  return sql.begin(async (tx) => {
    const [antes] = id ? await tx<{ obra_id: string; tipo: string; n: number }[]>`
      select obra_id, tipo, (select count(*)::int from auto_linhas where auto_id = autos.id) as n from autos where id = ${id} for update` : [];
    if (id && !antes) throw new ErroApp("Auto não encontrado.");
    if (antes?.n) {
      if (antes.obra_id !== d.obra_id || antes.tipo !== d.tipo) throw new ErroApp("O auto tem quantidades medidas: a obra e o tipo já não mudam.");
      await tx`update autos set ${tx(resto)} where id = ${id}`;
      return id!;
    }
    if (valor_enviado === null) {
      const [c] = await tx`select 1 from contrato_linhas where obra_id = ${d.obra_id} and tipo = ${d.tipo} limit 1`;
      if (!c) throw new ErroApp("Indique o valor enviado, ou importe primeiro os artigos do contrato desta obra.");
    }
    const linha = { ...resto, valor_enviado: valor_enviado ?? 0 };
    if (id) { await tx`update autos set ${tx(linha)} where id = ${id}`; return id; }
    const [r] = await tx<{ id: string }[]>`insert into autos ${tx({ ...linha, criado_por: por })} returning id`;
    return r.id;
  });
}
export const apagarAutoBD = (id: string) => sql`delete from autos where id = ${id}`;

/** Aprovado por obra e o que falta face ao valor adjudicado. */
export const faturadoPorObra = () => sql<{ id: string; codigo: string; nome: string; adjudicado: number | null; enviado: number; aprovado: number }[]>`
  select o.id, o.codigo, o.nome, ${valorComTM()}::float8 as adjudicado, sum(a.valor_enviado)::float8 as enviado, coalesce(sum(a.valor_aprovado), 0)::float8 as aprovado
    from obras o join autos a on a.obra_id = o.id group by o.id, o.codigo, o.nome, o.valor_adjudicado order by o.codigo desc`;

// ---------- Contrato e quantidades ----------

export type ObraAuto = { id: string; codigo: string; nome: string; morada: string | null; localidade: string | null; cliente: string | null; cliente_nif: string | null; diretor: string | null };
export const obraDoAuto = async (id: string): Promise<ObraAuto | null> => (eUuid(id) ? (await sql<ObraAuto[]>`
  select o.id, o.codigo, o.nome, o.morada, o.localidade, e.nome as cliente, e.nif as cliente_nif, c.nome as diretor
    from obras o left join empresas e on e.id = o.cliente_id left join colaboradores c on c.id = o.diretor_obra_id where o.id = ${id}`)[0] ?? null : null);

export type LinhaContrato = LinhaContratoXls & { id: string; medido: number };
export const linhasContrato = (obraId: string, tipo: TipoAuto) => sql<LinhaContrato[]>`
  select l.id, l.artigo, l.descricao, l.unidade, l.quantidade::float8 as quantidade, l.preco_unit::float8 as preco_unit,
         coalesce((select sum(x.quantidade) from auto_linhas x where x.linha_id = l.id), 0)::float8 as medido
    from contrato_linhas l where l.obra_id = ${obraId} and l.tipo = ${tipo} order by l.ordem`;

/** Linhas do contrato com o que foi medido nos autos anteriores e neste. */
export const linhasAuto = (a: Pick<Auto, "id" | "obra_id" | "tipo" | "numero">) => sql<LinhaAuto[]>`
  select l.id, l.artigo, l.descricao, l.unidade, l.quantidade::float8 as quantidade, l.preco_unit::float8 as preco_unit,
         coalesce(sum(x.quantidade) filter (where n.numero < ${a.numero}), 0)::float8 as anterior,
         coalesce(sum(x.quantidade) filter (where n.id = ${a.id}), 0)::float8 as atual
    from contrato_linhas l left join auto_linhas x on x.linha_id = l.id left join autos n on n.id = x.auto_id
   where l.obra_id = ${a.obra_id} and l.tipo = ${a.tipo} group by l.id, l.artigo, l.descricao, l.unidade, l.quantidade, l.preco_unit, l.ordem order by l.ordem`;

const recalcular = (tx: Tx, autoId: string) => tx`
  update autos set valor_enviado = greatest(0, coalesce((select round(sum(x.quantidade * l.preco_unit), 2) from auto_linhas x join contrato_linhas l on l.id = x.linha_id where x.auto_id = autos.id), 0))
   where id = ${autoId}`;

/** Grava as quantidades do mês e atualiza o valor do auto. Um auto aprovado não muda. */
export async function guardarQuantidadesBD(autoId: string, q: Map<string, number>) {
  await sql.begin(async (tx) => {
    const [a] = await tx<{ obra_id: string; tipo: string; valor_aprovado: number | null }[]>`select obra_id, tipo, valor_aprovado from autos where id = ${autoId} for update`;
    if (!a) throw new ErroApp("Auto não encontrado.");
    if (a.valor_aprovado !== null) throw new ErroApp("O auto já está aprovado. Para mudar quantidades, tire primeiro a aprovação.");
    const linhas = new Map((await tx<{ id: string; preco: number }[]>`
      select id, preco_unit::float8 as preco from contrato_linhas where obra_id = ${a.obra_id} and tipo = ${a.tipo} and quantidade is not null`).map((l) => [l.id, l.preco]));
    const rows = [...q].filter(([l, v]) => linhas.has(l) && v !== 0).map(([linha_id, quantidade]) => ({ auto_id: autoId, linha_id, quantidade }));
    if (rows.reduce((t, r) => t + r.quantidade * linhas.get(r.linha_id)!, 0) < -0.005) throw new ErroApp("O auto fica com valor negativo. Reveja os acertos.");
    await tx`delete from auto_linhas where auto_id = ${autoId}`;
    for (let i = 0; i < rows.length; i += 500) await tx`insert into auto_linhas ${tx(rows.slice(i, i + 500))}`;
    await recalcular(tx, autoId);
  });
}

/**
 * Artigos do contrato e autos já feitos, a partir do Excel. Substitui os artigos enquanto não houver quantidades medidas.
 * Um auto que já exista com o mesmo número fica com as linhas e mantém envio, aprovação e fatura.
 */
export async function importarContratoBD(obraId: string, contratos: Partial<Record<TipoAuto, ContratoXls>>, aprovados: boolean, por: string) {
  return sql.begin(async (tx) => {
    const [o] = await tx`select 1 from obras where id = ${obraId} for update`;
    if (!o) throw new ErroApp("Obra não encontrada.");
    const feito: { tipo: TipoAuto; linhas: number; contrato: number; autos: { numero: number; valor: number }[] }[] = [];
    for (const [tipo, c] of Object.entries(contratos) as [TipoAuto, ContratoXls][]) {
      const [m] = await tx`select 1 from auto_linhas x join contrato_linhas l on l.id = x.linha_id where l.obra_id = ${obraId} and l.tipo = ${tipo} limit 1`;
      if (m) throw new ErroApp("Esta obra já tem autos com quantidades medidas. Apague esses autos para importar de novo, ou altere os artigos um a um.");
      await tx`delete from contrato_linhas where obra_id = ${obraId} and tipo = ${tipo}`;
      const ids: string[] = [];
      for (let i = 0; i < c.linhas.length; i += 500) {
        // Os ids fazem-se aqui: a ordem do "returning" não é garantida no SQL Server
        const rows = c.linhas.slice(i, i + 500).map((l, k) => ({ id: randomUUID(), ...l, obra_id: obraId, tipo, ordem: (i + k + 1) * 10 }));
        await tx`insert into contrato_linhas ${tx(rows)}`;
        ids.push(...rows.map((x) => x.id));
      }
      const autos: { numero: number; valor: number }[] = [];
      const ultimo = Math.max(0, ...c.autos.map((a) => a.numero));
      for (const a of c.autos) {
        const mes = a.mes ?? a.data?.slice(0, 7);
        if (!mes) throw new ErroApp(`O auto n.º ${a.numero} do Excel não tem mês nem data.`);
        const envio = a.mes ? dataEnvio(mes, a.data) : a.data;
        const [n] = await tx<{ id: string }[]>`
          insert into autos ${tx({ obra_id: obraId, tipo, numero: a.numero, mes: `${mes}-01`, valor_enviado: 0, data_envio: envio, criado_por: por })}
          on conflict (obra_id, tipo, numero) do update set numero = excluded.numero returning id`;
        const rows = [...a.quantidades].map(([i, quantidade]) => ({ auto_id: n.id, linha_id: ids[i], quantidade }));
        for (let i = 0; i < rows.length; i += 500) await tx`insert into auto_linhas ${tx(rows.slice(i, i + 500))}`;
        await recalcular(tx, n.id);
        if (aprovados && envio && a.numero < ultimo) await tx`update autos set valor_aprovado = valor_enviado, data_aprovacao = data_envio where id = ${n.id} and valor_aprovado is null`;
        const [v] = await tx<{ v: number }[]>`select valor_enviado::float8 as v from autos where id = ${n.id}`;
        autos.push({ numero: a.numero, valor: v.v });
      }
      feito.push({ tipo, linhas: c.linhas.filter((l) => l.quantidade !== null).length, contrato: arred2(c.linhas.reduce((t, l) => t + (l.quantidade ?? 0) * (l.preco_unit ?? 0), 0)), autos });
    }
    return feito;
  });
}

/** Acrescenta (no fim) ou altera um artigo. O preço não muda depois de medido num auto aprovado. */
export async function guardarLinhaContratoBD(id: string | null, obraId: string, tipo: TipoAuto, d: LinhaContratoXls) {
  await sql.begin(async (tx) => {
    if (!id) {
      await tx`insert into contrato_linhas (obra_id, tipo, ordem, artigo, descricao, unidade, quantidade, preco_unit)
        select ${obraId}, ${tipo}, coalesce(max(ordem), 0) + 10, ${d.artigo}, ${d.descricao}, ${d.unidade}, ${d.quantidade}, ${d.preco_unit} from contrato_linhas where obra_id = ${obraId} and tipo = ${tipo}`;
      return;
    }
    const [l] = await tx<{ preco: number | null; medida: boolean; aprovada: boolean }[]>`
      select preco_unit::float8 as preco, exists (select 1 from auto_linhas x where x.linha_id = l.id) as medida,
             exists (select 1 from auto_linhas x join autos a on a.id = x.auto_id where x.linha_id = l.id and a.valor_aprovado is not null) as aprovada
        from contrato_linhas l where l.id = ${id} and l.obra_id = ${obraId} and l.tipo = ${tipo} for update`;
    if (!l) throw new ErroApp("Artigo não encontrado.");
    if (l.medida && d.quantidade === null) throw new ErroApp("O artigo já foi medido: não pode passar a título.");
    if (l.aprovada && l.preco !== d.preco_unit) throw new ErroApp("O artigo já está num auto aprovado: o preço não muda. Acrescente um artigo novo com o preço novo.");
    await tx`update contrato_linhas set ${tx(d)} where id = ${id}`;
    if (l.preco !== d.preco_unit) for (const a of await tx<{ id: string }[]>`select auto_id as id from auto_linhas where linha_id = ${id}`) await recalcular(tx, a.id);
  });
}
export async function apagarLinhaContratoBD(id: string, obraId: string) {
  const [m] = await sql`select 1 from auto_linhas where linha_id = ${id} limit 1`;
  if (m) throw new ErroApp("O artigo já foi medido num auto: não se apaga.");
  await sql`delete from contrato_linhas where id = ${id} and obra_id = ${obraId}`;
}

// ---------- Faturas de venda ----------

export type FaturaVenda = {
  id: string; numero: string; tipo: string; data: string; cliente_nome: string | null; total_liquido: number; pendente: number | null; referencia: string | null;
  anulada: boolean; obra_id: string | null; obra: string | null; obra_origem: string | null; auto: string | null;
};
export const listarFaturasVenda = (f: { ano?: number; mes?: number; obraId?: string; semObra?: boolean }) => sql<FaturaVenda[]>`
  select f.id, f.numero, f.tipo, f.data, f.cliente_nome, f.total_liquido::float8 as total_liquido, f.pendente::float8 as pendente, f.referencia, f.anulada, f.obra_id, o.codigo as obra, f.obra_origem,
         (select string_agg(ao.codigo || ' n.º ' || a.numero, ', ') from autos a join obras ao on ao.id = a.obra_id where a.n_fatura = f.numero) as auto
    from faturas_venda f left join obras o on o.id = f.obra_id
   where true ${f.ano ? sql`and extract(year from f.data) = ${f.ano}` : sql``} ${f.mes ? sql`and extract(month from f.data) = ${f.mes}` : sql``}
     ${f.obraId ? sql`and f.obra_id = ${f.obraId}` : sql``} ${f.semObra ? sql`and f.obra_id is null and not f.anulada` : sql``}
   order by f.data desc, f.numero desc limit 1000`;

export async function estadoFaturas() {
  const [r] = await sql<{ n: number; sem_obra: number; sincronizado: string | null }[]>`
    select count(*)::int as n, count(*) filter (where obra_id is null and not anulada)::int as sem_obra, max(atualizado_em) filter (where toconline_id is not null) as sincronizado from faturas_venda`;
  return r;
}

/** Escolha à mão: fica marcada, para as sincronizações seguintes não a mudarem. */
export const mudarObraFaturaBD = (id: string, obraId: string | null) =>
  sql`update faturas_venda set obra_id = ${obraId}, obra_origem = ${obraId ? "manual" : null} where id = ${id}`;

/**
 * Preenche a fatura nos autos que ainda não a têm: mesma obra, mesmo valor sem IVA e data a partir do mês do auto.
 * Só quando há um único auto e uma única fatura possíveis.
 */
async function ligarAutos(tx: Tx) {
  const r = await tx`
    with pares as (
      select a.id as auto_id, f.numero, count(*) over (partition by a.id) as na, count(*) over (partition by f.id) as nf
        from autos a join faturas_venda f on f.obra_id = a.obra_id and not f.anulada and f.tipo <> 'NC' and f.data >= a.mes and f.total_liquido = coalesce(a.valor_aprovado, a.valor_enviado)
       where a.n_fatura is null and a.data_envio is not null and f.total_liquido > 0 and not exists (select 1 from autos x where x.n_fatura = f.numero)
    )
    update autos set n_fatura = p.numero from pares p where p.auto_id = autos.id and p.na = 1 and p.nf = 1`;
  return r.count;
}

async function gravarFaturas(tx: Tx, faturas: FaturaLida[], origem: "referencia" | "contabilidade") {
  const obras = new Map((await tx<{ id: string; codigo: string }[]>`select id, codigo from obras`).map((o) => [o.codigo, o.id]));
  const desconhecidas = new Set<string>();
  const rows = faturas.map(({ obra, ...f }) => {
    const obra_id = obra ? obras.get(obra) ?? null : null;
    if (obra && !obra_id) desconhecidas.add(obra);
    return { ...f, obra_id, obra_origem: obra_id ? origem : null };
  });
  for (let i = 0; i < rows.length; i += 500) {
    const l = tx(rows.slice(i, i + 500));
    // O TOConline manda nos valores; os centros de custo mandam na obra; a escolha à mão manda sempre.
    if (origem === "contabilidade") {
      await tx`insert into faturas_venda as f ${l} on conflict (numero) do update set
        obra_id = case when f.obra_origem = 'manual' then f.obra_id else coalesce(excluded.obra_id, f.obra_id) end,
        obra_origem = case when f.obra_origem = 'manual' or excluded.obra_id is null then f.obra_origem else 'contabilidade' end,
        total_liquido = case when f.toconline_id is null then excluded.total_liquido else f.total_liquido end`;
    } else {
      await tx`insert into faturas_venda as f ${l} on conflict (numero) do update set
        toconline_id = excluded.toconline_id, tipo = excluded.tipo, data = excluded.data, cliente_nome = excluded.cliente_nome, cliente_nif = excluded.cliente_nif,
        total_liquido = excluded.total_liquido, pendente = excluded.pendente, referencia = excluded.referencia, anulada = false, atualizado_em = now(),
        obra_id = coalesce(f.obra_id, excluded.obra_id), obra_origem = case when f.obra_id is null then excluded.obra_origem else f.obra_origem end`;
    }
  }
  return [...desconhecidas].sort();
}

/** Faturas finalizadas do TOConline. As que tinham vindo de lá e já não vêm foram anuladas. */
export async function gravarFaturasTOConline(faturas: FaturaLida[]) {
  return sql.begin(async (tx) => {
    const desconhecidas = await gravarFaturas(tx, faturas, "referencia");
    const anuladas = await tx`update faturas_venda set anulada = true, atualizado_em = now()
      where toconline_id is not null and not anulada and toconline_id <> all(${faturas.map((f) => f.toconline_id!)})`;
    return { desconhecidas, anuladas: anuladas.count, ligados: await ligarAutos(tx) };
  });
}

/** Ficheiro dos centros de custo: estrutura por mês e obra de cada fatura. Os meses do ficheiro substituem os que existiam. */
export async function importarContabilidadeBD(c: Contabilidade, por: string) {
  return sql.begin(async (tx) => {
    const meses = [...c.estrutura].map(([mes, valor]) => ({ mes, valor, importado_por: por }));
    await tx`insert into estrutura_mensal ${tx(meses)} on conflict (mes) do update set valor = excluded.valor, importado_em = now(), importado_por = excluded.importado_por`;
    const desconhecidas = await gravarFaturas(tx, c.faturas, "contabilidade");
    return { desconhecidas, ligados: await ligarAutos(tx) };
  });
}

// ---------- Listagens por período ----------

/** Documentos de compra fechados, com o que falta faturar em cada encomenda (diretamente ou através da guia de receção). */
const docsCompra = () => sql`
  select d.id, d.obra_id, d.data, c.natureza, t.total_liquido as valor,
         case when c.natureza = 'encomenda' then (
           select coalesce(sum(round(l.total_liquido * greatest(0, 1 - q.faturada / l.quantidade), 2)), 0) from documentos_linhas l
             cross join lateral (
               select coalesce(sum(case when cd.natureza = 'fatura' then g.quantidade
                                        else least(g.quantidade, gf.faturada) end), 0) as faturada
                 from documentos_linhas_ligacoes g join documentos_linhas ld on ld.id = g.linha_destino_id join documentos dd on dd.id = ld.documento_id
                 join conf_documentos cd on cd.id = dd.tipo_documento_id
                cross join lateral (select coalesce(sum(g2.quantidade), 0) as faturada from documentos_linhas_ligacoes g2 join documentos_linhas l2 on l2.id = g2.linha_destino_id
                                      join documentos d2 on d2.id = l2.documento_id join conf_documentos c2 on c2.id = d2.tipo_documento_id
                                     where g2.linha_origem_id = ld.id and c2.natureza = 'fatura' and d2.estado <> 'anulado') gf
                where g.linha_origem_id = l.id and dd.estado <> 'anulado' and cd.natureza in ('guia', 'fatura')) q
            where l.documento_id = d.id) else 0 end as por_faturar
    from documentos d join conf_documentos c on c.id = d.tipo_documento_id join documentos_totais t on t.documento_id = d.id
   where d.estado = 'fechado' and c.natureza in ('encomenda', 'fatura')`;

export type Periodo = { ano: number | null; mes: number | null };
const noPeriodo = (p: Periodo) => sql`${p.ano ? sql`and extract(year from data) = ${p.ano}` : sql``} ${p.mes ? sql`and extract(month from data) = ${p.mes}` : sql``}`;
const daObra = (id?: string) => (id ? sql`and obra_id = ${id}` : sql``);

export type LinhaCompras = { obra_id: string; obra: string; obra_nome: string; periodo: string | null; encomendas: number; faturas: number; secos: number };
/** Por obra e mês (ou ano, sem ano escolhido). O seco conta na data da adjudicação do mapa; sem ela, o período vem a null. */
export const comprasPorPeriodo = (p: Periodo, obraId?: string) => sql<LinhaCompras[]>`
  select o.id as obra_id, o.codigo as obra, o.nome as obra_nome, to_char(x.data, ${p.ano ? sql`'YYYY-MM'` : sql`'YYYY'`}) as periodo,
         sum(x.en)::float8 as encomendas, sum(x.fc)::float8 as faturas, sum(x.se)::float8 as secos
    from (
      select obra_id, data, case when natureza = 'encomenda' then valor else 0 end as en, case when natureza = 'fatura' then valor else 0 end as fc, 0::numeric as se from (${docsCompra()}) d
      union all select m.obra_id, m.data_adjudicacao, 0, 0, t.seco from mapas m join mapas_totais t on t.mapa_id = m.id
      union all select h.obra_id, h.data, 0, 0, coalesce(h.seco, 0) from compras_historico h where not h.anulado
    ) x join obras o on o.id = x.obra_id
   where (x.en <> 0 or x.fc <> 0 or x.se <> 0) ${noPeriodo(p)} ${daObra(obraId)}
   group by o.id, o.codigo, o.nome, 4 order by o.codigo desc`;

export type DocCompra = { id: string; tipo: string; serie: string; numero: number; natureza: string; data: string; obra: string; fornecedor: string | null; valor: number; por_faturar: number };
export const listarDocsCompra = (p: Periodo, obraId?: string) => sql<DocCompra[]>`
  select x.id, c.codigo as tipo, ${prefixo('d', 'c', 's')} as serie, d.numero, x.natureza, x.data, o.codigo as obra, f.nome as fornecedor, x.valor::float8 as valor, x.por_faturar::float8 as por_faturar
    from (select * from (${docsCompra()}) y where true ${noPeriodo(p)} ${daObra(obraId)}) x
    join documentos d on d.id = x.id join conf_documentos c on c.id = d.tipo_documento_id join series s on s.id = d.serie_id join obras o on o.id = x.obra_id
    left join fornecedores f on f.id = d.fornecedor_id
   order by x.data desc, d.numero desc limit 500`;

export type LinhaCarteira = { obra_id: string | null; obra: string | null; obra_nome: string | null; cliente: string | null; diretor: string | null; mes: number; faturas: number; autos: number };
/** Faturas de venda e autos enviados por obra e mês. obra_id null = faturas ainda sem obra. */
export const carteira = (ano: number, obraId?: string) => sql<LinhaCarteira[]>`
  select o.id as obra_id, o.codigo as obra, o.nome as obra_nome, e.nome as cliente, c.nome as diretor, extract(month from x.data)::int as mes, sum(x.fa)::float8 as faturas, sum(x.au)::float8 as autos
    from (
      select obra_id, data, total_liquido as fa, 0::numeric as au from faturas_venda where not anulada
      union all select obra_id, mes, 0, coalesce(valor_aprovado, valor_enviado) from autos
    ) x left join obras o on o.id = x.obra_id left join empresas e on e.id = o.cliente_id left join colaboradores c on c.id = o.diretor_obra_id
   where extract(year from x.data) = ${ano} ${obraId ? sql`and x.obra_id = ${obraId}` : sql``}
   group by o.id, o.codigo, o.nome, e.nome, c.nome, 6 order by o.codigo desc nulls first`;
export const faturadoNoAno = async (ano: number, obraId?: string) =>
  (await sql<{ v: number }[]>`select coalesce(sum(total_liquido), 0)::float8 as v from faturas_venda where not anulada and extract(year from data) = ${ano} ${daObra(obraId)}`)[0].v;

export type ValoresAnalise = { encomendas: number; faturas_compra: number; autos: number; faturas_venda: number };
const movimentosAnalise = () => sql`
  select obra_id, data, case when natureza = 'encomenda' then por_faturar else 0 end as en, case when natureza = 'fatura' then valor else 0 end as fc, 0::numeric as au, 0::numeric as fv from (${docsCompra()}) d
  union all select obra_id, mes, 0, 0, valor_aprovado, 0 from autos where valor_aprovado is not null and n_fatura is null
  union all select obra_id, data, 0, 0, 0, total_liquido from faturas_venda where not anulada`;
const somasAnalise = () => sql`sum(x.en)::float8 as encomendas, sum(x.fc)::float8 as faturas_compra, sum(x.au)::float8 as autos, sum(x.fv)::float8 as faturas_venda`;
const comValores = () => sql`(x.en <> 0 or x.fc <> 0 or x.au <> 0 or x.fv <> 0)`;

export const analisePorObra = (p: Periodo, obraId?: string) => sql<(ValoresAnalise & { obra_id: string | null; obra: string | null; obra_nome: string | null })[]>`
  select o.id as obra_id, o.codigo as obra, o.nome as obra_nome, ${somasAnalise()} from (${movimentosAnalise()}) x left join obras o on o.id = x.obra_id
   where ${comValores()} ${noPeriodo(p)} ${obraId ? sql`and x.obra_id = ${obraId}` : sql``} group by o.id, o.codigo, o.nome order by o.codigo desc nulls first`;
/** Um período por linha: os meses do ano ou, sem ano, os anos. */
export const analisePorPeriodo = (ano: number | null, obraId?: string) => sql<(ValoresAnalise & { periodo: string })[]>`
  select to_char(x.data, ${ano ? sql`'YYYY-MM'` : sql`'YYYY'`}) as periodo, ${somasAnalise()} from (${movimentosAnalise()}) x
   where ${comValores()} ${noPeriodo({ ano, mes: null })} ${obraId ? sql`and x.obra_id = ${obraId}` : sql``} group by 1 order by 1`;

/** Estrutura e faturação acumuladas desde o início até ao fim do período, só até ao último mês com estrutura importada. */
export async function acumuladoEstrutura(p: Periodo) {
  const fim = p.ano ? `${p.ano}-${String(p.mes ?? 12).padStart(2, "0")}-01` : "2999-12-01";
  const [r] = await sql<{ ate: string | null; estrutura: number; faturado: number }[]>`
    with u as (select max(mes) as ate from estrutura_mensal where mes <= ${fim}::date)
    select to_char(u.ate, 'YYYY-MM') as ate, (select coalesce(sum(valor), 0)::float8 from estrutura_mensal where mes <= u.ate) as estrutura,
           (select coalesce(sum(total_liquido), 0)::float8 from faturas_venda where not anulada and data < u.ate + interval '1 month') as faturado from u`;
  return r;
}
