#!/usr/bin/env node
// Passa as compras do portal antigo (base EP_H2P) para o H2P360: famílias, unidades, artigos, fornecedores, clientes, obras,
// moradas, encomendas e faturas de compra, com as ligações entre linhas. No fim compara os totais por obra, fornecedor e mês.
//
// Uso: DESTINO="sqlserver://…;database=H2P360_DEV;…" node scripts/sqlserver/passar-compras.mjs [--gravar]
//      ORIGEM_BD (por omissão EP_H2P) é a base antiga, no mesmo servidor e com o mesmo login, que lá só pode ler.
//
// Sem --gravar faz tudo e desfaz no fim (só mostra o resultado). À base antiga só faz SELECT.
// Pode repetir-se: a tabela passagem_ep_h2p guarda o par antigo → novo. Os registos que já existem não se alteram,
// e as encomendas e faturas passadas antes são substituídas. Tudo numa transação.
// Só mostra códigos de obra, números de documento, contagens e somas.
import mssql from "mssql";
import { randomUUID } from "node:crypto";
import { lerLigacao } from "./ligar.mjs";

const { DESTINO, ORIGEM_BD = "EP_H2P" } = process.env;
const gravar = process.argv.includes("--gravar");
if (!DESTINO) { console.error("Defina DESTINO (sqlserver://…)."); process.exit(1); }
const cfg = lerLigacao(DESTINO);
if (cfg.database === ORIGEM_BD) { console.error("O destino não pode ser a base antiga."); process.exit(1); }

const SERIE = "Portal 2026"; // série própria: guarda os números originais sem chocar com os que já existem
const TIPOS = { 1: "ENC", 8: "FF" }; // CABECDOC.documentointid → conf_documentos.codigo
// O portal chama "Guia de Entrada" ao tipo 8, mas é lá que a H2P regista as faturas de compra (Paulo, 2026-12-29).
const IVA_CERTO = { 33: "23" }; // engano de escrita no portal, confirmado pelo Paulo
const UNIDADES = { un: "un", uni: "un", m: "m", mt: "m", mts: "m", met: "m", ml: "ml", vg: "vg", rolo: "rolo", cen: "cen", ct: "cen" };

const txt = (v) => { const t = String(v ?? "").trim(); return t && t.toLowerCase() !== "null" ? t : null; };
const chave = (v) => (txt(v) ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
const nif = (v) => txt(v)?.replace(/\s/g, "") ?? null;
const centimos = (v) => Math.round(Number(v) * 100);
const euros = (c) => (c / 100).toFixed(2);

const origem = await new mssql.ConnectionPool({ ...cfg, database: ORIGEM_BD }).connect();
const pool = await new mssql.ConnectionPool(cfg).connect();
const tx = new mssql.Transaction(pool);
const antigo = async (q) => (await origem.request().query(q)).recordset;
const novo = async (q, p = {}) => {
  const r = new mssql.Request(tx);
  for (const [k, v] of Object.entries(p)) r.input(k, v);
  return (await r.query(q)).recordset;
};
/** Insere linhas; cols = { coluna: tipo SQL }. */
async function inserir(tabela, cols, linhas) {
  const nomes = Object.keys(cols).map((c) => `[${c}]`).join(", ");
  const com = Object.entries(cols).map(([c, t]) => `[${c}] ${t} '$.${c}'`).join(", ");
  for (let i = 0; i < linhas.length; i += 500) {
    await new mssql.Request(tx).input("d", mssql.NVarChar(mssql.MAX), JSON.stringify(linhas.slice(i, i + 500)))
      .query(`INSERT INTO [${tabela}] (${nomes}) SELECT ${nomes} FROM OPENJSON(@d) WITH (${com})`)
      .catch((e) => { throw new Error(`${tabela}: ${e.message}`); });
  }
}
const ID = "uniqueidentifier", T = "nvarchar(max)";
let falhou = false;

try {
  // ---------- Ler a base antiga ----------
  const cab = await antigo(`SELECT intid, documentointid, numero, obra, fornecedor, moradaintid, responsavelnome, observacoes, fechado, fechoautomatico,
      CONVERT(varchar(10), criadoem, 23) AS data, CONVERT(varchar(23), CAST(criadoem AT TIME ZONE 'GMT Standard Time' AT TIME ZONE 'UTC' AS datetime2(3)), 126) AS criado,
      CAST(totalbaseiva AS varchar(30)) AS liquido, CAST(totaliva AS varchar(30)) AS iva FROM CABECDOC`);
  const lin = await antigo(`SELECT intid, cabecdocintid, linha, referencia, designacao, unidade, CAST(quantidade AS varchar(30)) AS q, CAST(precounitario AS varchar(30)) AS p,
      CAST(desconto AS varchar(30)) AS d, CAST(taxaiva AS varchar(30)) AS i FROM LINHASDOC`);
  const lig = await antigo("SELECT origemlinhaintid AS o, destinolinhaintid AS d, CAST(quantidade AS varchar(30)) AS q FROM LIGACOESDOC");
  const forn = await antigo("SELECT codigocliente, nomecliente, morada, localidade, codigopostal, numcontribuinte, tlmvl, email, inactivo FROM FORNECEDORES");
  const cli = await antigo("SELECT codigocliente, nomecliente, morada, localidade, codigopostal, numcontribuinte, tlmvl, email, inactivo FROM CLIENTES");
  const art = await antigo("SELECT codigoartigo, nomeartigo, codigofamilia, unidade, marca, inactivo, CAST(ultprecocusto AS varchar(30)) AS custo FROM ARTIGOS");
  const fam = await antigo("SELECT codigofamilia, nomefamilia, inactivo FROM FAMILIAS");
  const mor = await antigo("SELECT intid, codigo, szadrsdesc, morada, localidade, codigopostal, distrito, obs, contacto, tlmvl, email, codpais, pais, inactivo FROM MORADASCARGADESCARGA");
  const obr = await antigo(`SELECT fref, nmfref, cliente, clientenome, morada, localidade, codigopostal, CONVERT(varchar(10), u_datainic, 23) AS inicio,
      CONVERT(varchar(10), u_datafim, 23) AS fim, CONVERT(varchar(10), datafecho, 23) AS fecho, terminada FROM OBRAS`);

  const outros = [...new Set(cab.map((c) => c.documentointid))].filter((t) => !TIPOS[t]);
  if (outros.length) throw new Error(`Há tipos de documento que não conheço: ${outros.join(", ")}`);

  await tx.begin();
  await novo(`IF OBJECT_ID('dbo.passagem_ep_h2p') IS NULL CREATE TABLE dbo.passagem_ep_h2p (
    tabela nvarchar(40) NOT NULL, antigo nvarchar(100) NOT NULL, novo uniqueidentifier NOT NULL, criado bit NOT NULL, PRIMARY KEY (tabela, antigo))`);
  const passados = await novo("SELECT tabela, antigo, novo FROM passagem_ep_h2p");
  const pares = [];
  const resumo = [];

  /** Junta os registos antigos aos novos: primeiro o que já se passou, depois as chaves (por ordem), e só então cria. */
  async function juntar(tabela, rows, { cod, existentes, chaves, criar, cols }) {
    const ids = new Set(existentes.map((e) => e.id));
    const antes = new Map(passados.filter((p) => p.tabela === tabela && ids.has(p.novo)).map((p) => [p.antigo, p.novo]));
    const indices = chaves.map(([, doNovo]) => new Map(existentes.filter((e) => doNovo(e)).map((e) => [doNovo(e), e.id])));
    const mapa = new Map(), novos = [];
    for (const r of rows) {
      const c = txt(cod(r));
      let id = antes.get(c);
      for (let k = 0; !id && k < chaves.length; k++) { const v = chaves[k][0](r); if (v) id = indices[k].get(v); }
      const criado = !id;
      if (!id) {
        id = randomUUID().toUpperCase();
        novos.push({ id, ...criar(r) });
        chaves.forEach(([doAntigo], k) => { const v = doAntigo(r); if (v) indices[k].set(v, id); });
      }
      mapa.set(chave(c), id);
      if (!antes.has(c)) pares.push({ tabela, antigo: c, novo: id, criado: criado ? 1 : 0 });
    }
    await inserir(tabela, { id: ID, ...cols }, novos);
    resumo.push(`${tabela}: ${rows.length} no portal, ${rows.length - novos.length} já existiam, ${novos.length} criados`);
    return mapa;
  }

  // ---------- Tabelas auxiliares ----------
  const unExist = new Set((await novo("SELECT codigo FROM unidades_medida")).map((u) => u.codigo.toLowerCase()));
  const desconhecidas = [...new Set([...lin, ...art].map((l) => chave(l.unidade)).filter((u) => u && !UNIDADES[u] && !unExist.has(u)))];
  if (desconhecidas.length) throw new Error(`Unidades por mapear: ${desconhecidas.join(", ")}`);
  const unidade = (u) => { const k = chave(u); return UNIDADES[k] ?? (unExist.has(k) ? k : "un"); };
  const DESIG = { un: "Unidade", m: "Metro", ml: "Metro linear", vg: "Valor global", rolo: "Rolo", cen: "Cento" };
  const faltam = [...new Set([...lin, ...art].map((l) => unidade(l.unidade)))].filter((u) => !unExist.has(u));
  await inserir("unidades_medida", { codigo: "nvarchar(60)", designacao: T }, faltam.map((u) => ({ codigo: u, designacao: DESIG[u] ?? u })));
  const famExist = new Set((await novo("SELECT codigo FROM familias")).map((f) => chave(f.codigo)));
  const famNovas = fam.filter((f) => !famExist.has(chave(f.codigofamilia)));
  await inserir("familias", { codigo: "nvarchar(60)", nome: T, ativa: "bit" }, famNovas.map((f) => ({ codigo: txt(f.codigofamilia), nome: txt(f.nomefamilia) ?? txt(f.codigofamilia), ativa: f.inactivo ? 0 : 1 })));
  const famTodas = new Set([...famExist, ...famNovas.map((f) => chave(f.codigofamilia))]);
  resumo.push(`unidades criadas: ${faltam.join(", ") || "nenhuma"}; famílias criadas: ${famNovas.length}`);

  const artigos = await juntar("artigos", art, {
    cod: (a) => a.codigoartigo, existentes: await novo("SELECT id, referencia FROM artigos"),
    chaves: [[(a) => chave(a.codigoartigo), (e) => chave(e.referencia)]],
    cols: { referencia: T, designacao: T, familia_codigo: T, unidade: T, marca: T, ativo: "bit", preco_custo: "decimal(12,4)" },
    criar: (a) => ({ referencia: txt(a.codigoartigo), designacao: txt(a.nomeartigo) ?? txt(a.codigoartigo), familia_codigo: famTodas.has(chave(a.codigofamilia)) ? txt(a.codigofamilia) : null,
      unidade: unidade(a.unidade), marca: txt(a.marca), ativo: a.inactivo ? 0 : 1, preco_custo: a.custo }),
  });
  const fornecedores = await juntar("fornecedores", forn, {
    cod: (f) => f.codigocliente, existentes: await novo("SELECT id, codigo_erp, nif FROM fornecedores"),
    chaves: [[(f) => chave(f.codigocliente), (e) => chave(e.codigo_erp)], [(f) => nif(f.numcontribuinte), (e) => nif(e.nif)]],
    cols: { codigo_erp: T, nome: T, nif: T, email: T, telemovel: T, morada: T, codigo_postal: T, localidade: T, ativo: "bit" },
    criar: (f) => ({ codigo_erp: txt(f.codigocliente), nome: txt(f.nomecliente) ?? txt(f.codigocliente), nif: nif(f.numcontribuinte), email: txt(f.email), telemovel: txt(f.tlmvl),
      morada: txt(f.morada), codigo_postal: txt(f.codigopostal), localidade: txt(f.localidade), ativo: f.inactivo ? 0 : 1 }),
  });
  const empresas = await juntar("empresas", cli, {
    cod: (c) => c.codigocliente, existentes: await novo("SELECT id, nif, nome FROM empresas"),
    chaves: [[(c) => nif(c.numcontribuinte), (e) => nif(e.nif)], [(c) => chave(c.nomecliente), (e) => chave(e.nome)]],
    cols: { nome: T, nif: T, morada: T, codigo_postal: T, localidade: T, email: T, telefone: T, e_cliente: "bit", ativa: "bit" },
    criar: (c) => ({ nome: txt(c.nomecliente) ?? `Cliente ${txt(c.codigocliente)}`, nif: nif(c.numcontribuinte), morada: txt(c.morada), codigo_postal: txt(c.codigopostal),
      localidade: txt(c.localidade), email: txt(c.email), telefone: txt(c.tlmvl), e_cliente: 1, ativa: c.inactivo ? 0 : 1 }),
  });
  const cliPorNome = new Map(cli.map((c) => [chave(c.nomecliente), empresas.get(chave(c.codigocliente))]));
  const obras = await juntar("obras", obr, {
    cod: (o) => o.fref, existentes: await novo("SELECT id, codigo FROM obras"),
    chaves: [[(o) => chave(o.fref), (e) => chave(e.codigo)]],
    cols: { codigo: T, nome: T, cliente_id: ID, morada: T, localidade: T, codigo_postal: T, estado: T, data_inicio: "date", data_fim_prevista: "date", data_fecho: "date" },
    criar: (o) => ({ codigo: txt(o.fref), nome: txt(o.nmfref) ?? txt(o.fref), cliente_id: empresas.get(chave(o.cliente)) ?? cliPorNome.get(chave(o.clientenome) || "?") ?? null,
      morada: txt(o.morada), localidade: txt(o.localidade), codigo_postal: txt(o.codigopostal), estado: o.terminada ? "concluida" : "em_curso",
      data_inicio: o.inicio > "1901" ? o.inicio : null, data_fim_prevista: o.fim > "1901" ? o.fim : null, data_fecho: o.terminada && o.fecho > "1901" ? o.fecho : null }),
  });
  const moradas = await juntar("moradas_carga_descarga", mor, {
    cod: (m) => m.intid, existentes: await novo("SELECT id FROM moradas_carga_descarga"), chaves: [],
    cols: { descricao: T, morada: T, localidade: T, codigo_postal: T, distrito: T, contacto: T, telemovel: T, email: T, codigo_pais: T, pais: T, observacoes: T, ativo: "bit" },
    criar: (m) => ({ descricao: txt(m.szadrsdesc) ?? txt(m.morada) ?? txt(m.codigo), morada: txt(m.morada), localidade: txt(m.localidade), codigo_postal: txt(m.codigopostal), distrito: txt(m.distrito),
      contacto: txt(m.contacto), telemovel: txt(m.tlmvl), email: txt(m.email), codigo_pais: txt(m.codpais) ?? "PT", pais: txt(m.pais) ?? "Portugal", observacoes: txt(m.obs), ativo: m.inactivo ? 0 : 1 }),
  });

  // ---------- Encomendas e faturas de compra ----------
  let [serie] = await novo("SELECT id FROM series WHERE nome = @n", { n: SERIE });
  if (!serie) {
    serie = { id: randomUUID().toUpperCase() };
    // Inativa: serve só para guardar os números do portal, não para documentos novos.
    await inserir("series", { id: ID, nome: T, ativo: "bit" }, [{ id: serie.id, nome: SERIE, ativo: 0 }]);
  }
  const conf = new Map((await novo("SELECT id, codigo FROM conf_documentos WHERE codigo IN ('ENC', 'FF')")).map((c) => [c.codigo, c.id]));
  for (const c of Object.values(TIPOS)) if (!conf.has(c)) throw new Error(`Falta o tipo de documento ${c} no destino.`);
  // Só se apaga o que veio de uma passagem anterior: os documentos desta série.
  const [{ n: presos }] = await novo(`SELECT COUNT(*) AS n FROM documentos_linhas_ligacoes g
      JOIN documentos_linhas a ON a.id = g.linha_origem_id JOIN documentos da ON da.id = a.documento_id
      JOIN documentos_linhas b ON b.id = g.linha_destino_id JOIN documentos db ON db.id = b.documento_id
     WHERE da.serie_id <> db.serie_id AND @s IN (da.serie_id, db.serie_id)`, { s: serie.id });
  if (presos) throw new Error(`Já há ${presos} ligações entre documentos passados e documentos feitos no H2P360: não os substituo.`);
  await novo(`DELETE g FROM documentos_linhas_ligacoes g JOIN documentos_linhas l ON l.id = g.linha_origem_id JOIN documentos d ON d.id = l.documento_id WHERE d.serie_id = @s;
    DELETE FROM documentos WHERE serie_id = @s; DELETE FROM passagem_ep_h2p WHERE tabela = 'documentos';`, { s: serie.id });

  const pessoas = new Map((await novo("SELECT id, nome FROM colaboradores")).map((c) => [chave(c.nome), c.id]));
  const idDoc = new Map(cab.map((c) => [c.intid, randomUUID().toUpperCase()])), idLin = new Map(lin.map((l) => [l.intid, randomUUID().toUpperCase()]));
  const semResp = new Set();
  // Duplicar um documento no portal deixa uma ligação entre os dois, mas o original continua válido (Paulo, 2026-12-29).
  // Aqui uma ligação quer dizer "satisfeito por", por isso entre documentos do mesmo tipo fica só uma nota.
  const docDe = new Map(lin.map((l) => [l.intid, l.cabecdocintid])), cabDe = new Map(cab.map((c) => [c.intid, c]));
  const deLigacao = (g) => [cabDe.get(docDe.get(g.o)), cabDe.get(docDe.get(g.d))];
  const eDuplicado = (g) => { const [a, b] = deLigacao(g); return a.documentointid === b.documentointid; };
  const ligUteis = lig.filter((g) => !eDuplicado(g)), originais = new Map();
  for (const g of lig.filter(eDuplicado)) { const [a, b] = deLigacao(g); originais.set(b.intid, (originais.get(b.intid) ?? new Set()).add(a.numero)); }
  await inserir("documentos", { id: ID, tipo_documento_id: ID, serie_id: ID, numero: "int", data: "date", fornecedor_id: ID, obra_id: ID, morada_descarga_id: ID, responsavel_id: ID,
    observacoes: T, estado: T, fechado_em: "datetime2", created_at: "datetime2" }, cab.map((c) => {
    const obra = obras.get(chave(c.obra)), f = fornecedores.get(chave(c.fornecedor));
    if (!obra || !f) throw new Error(`Documento ${TIPOS[c.documentointid]} ${c.numero}: não encontrei a obra ou o fornecedor.`);
    const resp = pessoas.get(chave(c.responsavelnome)) ?? null;
    if (!resp && txt(c.responsavelnome)) semResp.add(chave(c.responsavelnome));
    const obs = [txt(c.observacoes), originais.has(c.intid) ? `Duplicado do n.º ${[...originais.get(c.intid)].join(", ")} no portal` : null, !resp && txt(c.responsavelnome) ? `Responsável no portal: ${txt(c.responsavelnome)}` : null].filter(Boolean).join("\n") || null;
    // No H2P360 "fechado" é documento emitido (conta como comprometido); o que falta receber vem das ligações entre linhas.
    return { id: idDoc.get(c.intid), tipo_documento_id: conf.get(TIPOS[c.documentointid]), serie_id: serie.id, numero: c.numero, data: c.data, fornecedor_id: f, obra_id: obra,
      morada_descarga_id: c.moradaintid ? moradas.get(String(c.moradaintid)) ?? null : null, responsavel_id: resp, observacoes: obs, estado: "fechado", fechado_em: c.criado, created_at: c.criado };
  }));
  await inserir("documentos_linhas", { id: ID, documento_id: ID, ordem: "int", artigo_id: ID, referencia: T, designacao: T, quantidade: "decimal(14,3)", unidade: T,
    preco_unitario: "decimal(14,4)", desconto_pct: "decimal(5,2)", iva_pct: "decimal(5,2)" }, lin.map((l) => ({
    id: idLin.get(l.intid), documento_id: idDoc.get(l.cabecdocintid), ordem: l.linha * 10, artigo_id: artigos.get(chave(l.referencia)) ?? null, referencia: txt(l.referencia),
    designacao: txt(l.designacao) ?? txt(l.referencia) ?? "?", quantidade: l.q, unidade: unidade(l.unidade), preco_unitario: l.p, desconto_pct: l.d, iva_pct: IVA_CERTO[Number(l.i)] ?? l.i })));
  await inserir("documentos_linhas_ligacoes", { linha_origem_id: ID, linha_destino_id: ID, quantidade: "decimal(14,3)" },
    ligUteis.map((g) => ({ linha_origem_id: idLin.get(g.o), linha_destino_id: idLin.get(g.d), quantidade: g.q })));
  pares.push(...cab.map((c) => ({ tabela: "documentos", antigo: String(c.intid), novo: idDoc.get(c.intid), criado: 1 })));
  await inserir("passagem_ep_h2p", { tabela: T, antigo: T, novo: ID, criado: "bit" }, pares);
  resumo.push(`documentos: ${cab.length}, linhas: ${lin.length} (${lin.filter((l) => !artigos.has(chave(l.referencia))).length} sem artigo), ligações: ${ligUteis.length} de ${lig.length} (as outras são duplicações)`);

  // ---------- Conferência ----------
  const feitos = new Map((await novo(`SELECT d.id, CAST(t.total_liquido AS varchar(30)) AS liquido, CAST(t.total_iva AS varchar(30)) AS iva, t.n_linhas
      FROM documentos d JOIN documentos_totais t ON t.documento_id = d.id WHERE d.serie_id = @s`, { s: serie.id })).map((d) => [d.id, d]));
  const nLin = Map.groupBy(lin, (l) => l.cabecdocintid);
  if (feitos.size !== cab.length) throw new Error(`${cab.length} documentos no portal e ${feitos.size} no H2P360.`);
  const erros = [], ivaCorrigido = new Map();
  for (const l of lin) if (IVA_CERTO[Number(l.i)]) {
    const base = Number(l.q) * Number(l.p) * (1 - Number(l.d) / 100);
    ivaCorrigido.set(l.cabecdocintid, (ivaCorrigido.get(l.cabecdocintid) ?? 0) + centimos((base * (Number(IVA_CERTO[Number(l.i)]) - Number(l.i))) / 100));
  }
  for (const [nome, grupo] of [["documento", (c) => `${TIPOS[c.documentointid]} ${c.numero}`], ["obra", (c) => `${TIPOS[c.documentointid]} ${txt(c.obra)}`],
    ["fornecedor", (c) => `${TIPOS[c.documentointid]} fornecedor ${txt(c.fornecedor)}`], ["mês", (c) => `${TIPOS[c.documentointid]} ${c.data.slice(0, 7)}`]]) {
    let max = 0, n = 0;
    for (const [g, docs] of Map.groupBy(cab, grupo)) {
      n++;
      let dif = 0, difIva = 0, linhas = 0;
      for (const c of docs) {
        const f = feitos.get(idDoc.get(c.intid)), nl = nLin.get(c.intid)?.length ?? 0;
        if (f.n_linhas !== nl) erros.push(`${TIPOS[c.documentointid]} ${c.numero}: ${nl} linhas no portal e ${f.n_linhas} no H2P360`);
        dif += centimos(f.liquido) - centimos(c.liquido); difIva += centimos(f.iva) - centimos(c.iva) - (ivaCorrigido.get(c.intid) ?? 0); linhas += nl;
      }
      max = Math.max(max, Math.abs(dif), Math.abs(difIva));
      // Cada linha pode diferir 1 cêntimo por arredondamento
      if (Math.max(Math.abs(dif), Math.abs(difIva)) > linhas) erros.push(`${g}: diferença de ${euros(dif)} (IVA ${euros(difIva)})`);
    }
    resumo.push(`totais por ${nome}: ${n} comparados, maior diferença ${euros(max)} €`);
  }
  for (const [cod, docs] of Map.groupBy(cab, (c) => TIPOS[c.documentointid]))
    resumo.push(`${cod}: ${docs.length} documentos, sem IVA ${euros(docs.reduce((s, c) => s + centimos(c.liquido), 0))} no portal e ${euros(docs.reduce((s, c) => s + centimos(feitos.get(idDoc.get(c.intid)).liquido), 0))} no H2P360`);

  // ---------- Para decidir ----------
  const nomeDoc = (c) => `${txt(c.obra)}/${c.numero}`;
  const lista = (docs) => docs.map((c) => `${nomeDoc(c)} ${c.liquido}`).join("; ") || "nenhuma";
  const duplicadas = (t) => cab.filter((c) => c.documentointid === t && lig.some((g) => eDuplicado(g) && deLigacao(g)[0] === c));
  const temOrigem = new Set(ligUteis.map((g) => deLigacao(g)[1].intid)), temFatura = new Set(ligUteis.map((g) => deLigacao(g)[0].intid));
  const semEncomenda = cab.filter((c) => c.documentointid === 8 && !temOrigem.has(c.intid));
  const manuais = cab.filter((c) => c.documentointid === 1 && c.fechado && !c.fechoautomatico && !temFatura.has(c.intid));
  // Faturas soltas da mesma obra e do mesmo fornecedor: podem ser as que fecharam a encomenda
  const provaveis = (e) => semEncomenda.filter((f) => chave(f.obra) === chave(e.obra) && chave(f.fornecedor) === chave(e.fornecedor));
  const rever = [
    `encomendas duplicadas (ficam as duas): ${lista(duplicadas(1))}`,
    `faturas duplicadas (ficam as duas): ${lista(duplicadas(8))}`,
    `faturas sem encomenda ligada: ${lista(semEncomenda)}`,
    `encomendas fechadas à mão, sem fatura ligada: ${manuais.map((c) => `${nomeDoc(c)} ${c.liquido} [faturas possíveis: ${lista(provaveis(c))}]`).join("; ") || "nenhuma"}`,
    `linhas em centos (CEN/CT): ${lin.filter((l) => unidade(l.unidade) === "cen").length}; IVA corrigido: ${[...ivaCorrigido.keys()].map((i) => nomeDoc(cabDe.get(i))).join(", ") || "nenhum"}`,
    `responsáveis sem correspondência: ${semResp.size} pessoas (o nome fica nas observações)`,
  ];
  console.log(resumo.map((r) => `ok  ${r}`).join("\n"));
  console.log(rever.map((r) => `rever  ${r}`).join("\n"));
  if (erros.length) throw new Error(`os totais não coincidem:\n${erros.slice(0, 30).join("\n")}`);
  if (gravar) { await tx.commit(); console.log("Gravado."); }
  else { await tx.rollback(); console.log("Ensaio sem gravar: ficou tudo como estava. Para gravar, acrescente --gravar."); }
} catch (e) {
  falhou = true;
  await tx.rollback().catch(() => {});
  console.error(`FALHOU, nada foi gravado: ${e.message}`);
} finally {
  await origem.close();
  await pool.close();
}
process.exit(falhou ? 1 : 0);
