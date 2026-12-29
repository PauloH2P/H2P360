import "server-only";
import type postgres from "postgres";
import { sql } from "@/lib/db";
import {
  chaveRef, planoFornecedor, planoGeral, precoLiquido, type ArtigoBase, type LinhaArtigo, type PrecoAtual, type PrecoLido,
} from "@/lib/artigos-excel";
import { codigosUnidades } from "./tabelas";
import { ErroApp } from "./erros";
import { eUuid } from "./colaboradores";

// Preço de cada artigo por fornecedor (artigos_fornecedores) e listas de artigos em Excel.

type Tx = postgres.Sql | postgres.TransactionSql;
const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });

export type PrecoFornecedor = {
  artigo_id: string; referencia: string; designacao: string; familia_codigo: string | null; unidade: string; artigo_ativo: boolean;
  referencia_fornecedor: string | null; preco: number; desconto_pct: number; preco_atualizado_em: string;
};

/** Lista de artigos com preço de um fornecedor. */
export async function listarPrecosFornecedor(fornecedorId: string): Promise<PrecoFornecedor[]> {
  if (!eUuid(fornecedorId)) return [];
  return sql<PrecoFornecedor[]>`
    select a.id as artigo_id, a.referencia, a.designacao, a.familia_codigo, a.unidade, a.ativo as artigo_ativo,
           p.referencia_fornecedor, p.preco::float8 as preco, p.desconto_pct::float8 as desconto_pct, p.preco_atualizado_em
      from artigos_fornecedores p join artigos a on a.id = p.artigo_id
     where p.fornecedor_id = ${fornecedorId} order by a.familia_codigo, a.referencia`;
}

export type PrecoArtigo = { fornecedor_id: string; fornecedor: string; ativo: boolean; referencia_fornecedor: string | null; preco: number; desconto_pct: number; preco_atualizado_em: string };

/** Preços de um artigo em todos os fornecedores, do mais barato para o mais caro. */
export async function listarPrecosArtigo(artigoId: string) {
  if (!eUuid(artigoId)) return [];
  const r = await sql<PrecoArtigo[]>`
    select p.fornecedor_id, f.nome as fornecedor, f.ativo, p.referencia_fornecedor, p.preco::float8 as preco, p.desconto_pct::float8 as desconto_pct, p.preco_atualizado_em
      from artigos_fornecedores p join fornecedores f on f.id = p.fornecedor_id where p.artigo_id = ${artigoId}`;
  return [...r].sort((a, b) => precoLiquido(a) - precoLiquido(b));
}

/** Por artigo: quantos fornecedores ativos têm preço e qual é o mais barato (já com desconto). */
export async function melhoresPrecos() {
  const r = await sql<{ artigo_id: string; fornecedor: string; preco: number; desconto_pct: number }[]>`
    select p.artigo_id, f.nome as fornecedor, p.preco::float8 as preco, p.desconto_pct::float8 as desconto_pct
      from artigos_fornecedores p join fornecedores f on f.id = p.fornecedor_id where f.ativo`;
  const m = new Map<string, { n: number; liquido: number; fornecedor: string }>();
  for (const p of r) {
    const liquido = precoLiquido(p), x = m.get(p.artigo_id);
    if (!x) m.set(p.artigo_id, { n: 1, liquido, fornecedor: p.fornecedor });
    else { x.n++; if (liquido < x.liquido) { x.liquido = liquido; x.fornecedor = p.fornecedor; } }
  }
  return m;
}

/** Preços do fornecedor de um documento, por artigo e pela referência do próprio fornecedor (só se for de um único artigo). */
export async function precosDoFornecedor(tx: Tx, fornecedorId: string | null) {
  const r = fornecedorId ? await tx<{ artigo_id: string; referencia_fornecedor: string | null; preco: number; desconto_pct: number }[]>`
    select artigo_id, referencia_fornecedor, preco::float8 as preco, desconto_pct::float8 as desconto_pct
      from artigos_fornecedores where fornecedor_id = ${fornecedorId}` : [];
  const refs = new Map<string, string | null>();
  for (const p of r) {
    if (!p.referencia_fornecedor) continue;
    const k = chaveRef(p.referencia_fornecedor);
    refs.set(k, refs.has(k) ? null : p.artigo_id);
  }
  // A referência de um artigo da lista geral ganha sempre à do fornecedor.
  if (refs.size) for (const a of await tx<{ referencia: string }[]>`select referencia from artigos`) refs.delete(chaveRef(a.referencia));
  return {
    lista: r.map((p) => ({ ...p, referencia_fornecedor: p.referencia_fornecedor && refs.get(chaveRef(p.referencia_fornecedor)) ? p.referencia_fornecedor : null })),
    porArtigo: new Map(r.map((p) => [p.artigo_id, { preco: p.preco, desconto_pct: p.desconto_pct }])),
    porRef: (ref: string | null) => (ref ? refs.get(chaveRef(ref)) ?? null : null),
  };
}

export async function guardarPrecoBD(d: { artigo_id: string; fornecedor_id: string; referencia_fornecedor: string | null; preco: number; desconto_pct: number }, por: string) {
  await sql.begin(async (tx) => {
    const [antes] = await tx<{ preco: number; desconto_pct: number; data: string }[]>`
      select preco::float8 as preco, desconto_pct::float8 as desconto_pct, preco_atualizado_em as data
        from artigos_fornecedores where artigo_id = ${d.artigo_id} and fornecedor_id = ${d.fornecedor_id} for update`;
    const igual = antes && antes.preco === d.preco && antes.desconto_pct === d.desconto_pct;
    await gravarPrecos(tx, [{ ...d, preco_atualizado_em: igual ? antes.data : hoje(), atualizado_por: por }]);
  });
}

export async function apagarPrecoBD(artigoId: string, fornecedorId: string) {
  const r = await sql`delete from artigos_fornecedores where artigo_id = ${artigoId} and fornecedor_id = ${fornecedorId}`;
  if (!r.count) throw new ErroApp("Esse preço já não existe.");
}

type LinhaPreco = { artigo_id: string; fornecedor_id: string; referencia_fornecedor: string | null; preco: number; desconto_pct: number; preco_atualizado_em: string; atualizado_por: string };
async function gravarPrecos(tx: Tx, linhas: LinhaPreco[]) {
  for (let i = 0; i < linhas.length; i += 200) {
    await tx`insert into artigos_fornecedores ${tx(linhas.slice(i, i + 200))}
             on conflict (artigo_id, fornecedor_id) do update set referencia_fornecedor = excluded.referencia_fornecedor, preco = excluded.preco,
               desconto_pct = excluded.desconto_pct, preco_atualizado_em = excluded.preco_atualizado_em, atualizado_por = excluded.atualizado_por`;
  }
}

// ---------- Excel ----------

type ArtigoBD = ArtigoBase & { id: string; preco_atualizado_em: string | null };
const lerArtigos = (tx: Tx) => tx<ArtigoBD[]>`
  select id, referencia, designacao, familia_codigo, unidade, marca, preco_custo::float8 as preco_custo, preco1::float8 as preco1,
         preco2::float8 as preco2, preco3::float8 as preco3, visivel_app, ativo, preco_atualizado_em from artigos order by familia_codigo, referencia`;
export const todosArtigos = () => lerArtigos(sql);

const tabelas = async () => {
  const [familias, unidades] = await Promise.all([sql<{ codigo: string; nome: string }[]>`select codigo, nome from familias`, codigosUnidades()]);
  return { familias: [...familias], unidades };
};

async function gravarArtigos(tx: Tx, linhas: ArtigoBase[], atuais: Map<string, ArtigoBD>) {
  const rows = linhas.map((a) => {
    const antes = atuais.get(chaveRef(a.referencia));
    const mudou = a.preco_custo !== (antes?.preco_custo ?? null);
    return { ...a, preco_atualizado_em: mudou ? hoje() : antes?.preco_atualizado_em ?? null };
  });
  for (let i = 0; i < rows.length; i += 200) {
    await tx`insert into artigos ${tx(rows.slice(i, i + 200))}
             on conflict (referencia) do update set designacao = excluded.designacao, familia_codigo = excluded.familia_codigo, unidade = excluded.unidade,
               marca = excluded.marca, preco_custo = excluded.preco_custo, preco1 = excluded.preco1, preco2 = excluded.preco2, preco3 = excluded.preco3,
               visivel_app = excluded.visivel_app, ativo = excluded.ativo, preco_atualizado_em = excluded.preco_atualizado_em`;
  }
}

/** Compara o Excel com a lista geral e, com gravar, cria os novos e atualiza os alterados. As linhas com erro ficam de fora. */
export async function importarListaGeralBD(linhas: LinhaArtigo[], gravar: boolean) {
  const t = await tabelas();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${"artigos-excel"}))`;
    const artigos = await lerArtigos(tx);
    const p = planoGeral(linhas, artigos, t);
    if (gravar) await gravarArtigos(tx, [...p.novos, ...p.alterados], new Map(artigos.map((a) => [chaveRef(a.referencia), a])));
    return p;
  });
}

/** O mesmo para a lista de um fornecedor: cria na lista geral os artigos que faltam e grava os preços deste fornecedor. */
export async function importarListaFornecedorBD(fornecedorId: string, linhas: LinhaArtigo[], x: { gravar: boolean; familiaNovos: string | null; podeCriar: boolean; por: string }) {
  const t = await tabelas();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${"artigos-excel"}))`;
    const [f] = await tx`select 1 from fornecedores where id = ${fornecedorId}`;
    if (!f) throw new ErroApp("Fornecedor não encontrado.");
    const artigos = await lerArtigos(tx);
    const precos = await tx<(PrecoAtual & { data: string })[]>`
      select a.referencia, p.referencia_fornecedor, p.preco::float8 as preco, p.desconto_pct::float8 as desconto_pct, p.preco_atualizado_em as data
        from artigos_fornecedores p join artigos a on a.id = p.artigo_id where p.fornecedor_id = ${fornecedorId}`;
    const p = planoFornecedor(linhas, artigos, precos, t, x.familiaNovos, x.podeCriar);
    if (x.gravar) {
      if (p.artigos.length) await gravarArtigos(tx, p.artigos, new Map());
      const ids = new Map((p.artigos.length ? await lerArtigos(tx) : artigos).map((a) => [chaveRef(a.referencia), a.id]));
      const datas = new Map(precos.map((a) => [chaveRef(a.referencia), a.data]));
      await gravarPrecos(tx, [...p.novos, ...p.alterados].map((l: PrecoLido) => ({
        artigo_id: ids.get(chaveRef(l.referencia))!, fornecedor_id: fornecedorId, referencia_fornecedor: l.referencia_fornecedor, preco: l.preco, desconto_pct: l.desconto_pct,
        preco_atualizado_em: l.mudou_preco ? hoje() : datas.get(chaveRef(l.referencia)) ?? hoje(), atualizado_por: x.por,
      })));
    }
    return p;
  });
}
