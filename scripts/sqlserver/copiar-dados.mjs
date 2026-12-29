#!/usr/bin/env node
// Copia todos os dados do Postgres (Supabase) para uma base de dados SQL Server vazia com o esquema já criado,
// e no fim compara o número de linhas de cada tabela. Ao Postgres só faz leituras.
//
// Uso: ORIGEM=postgres://… DESTINO="sqlserver://servidor:1433;database=…;user=…;password={…};…" node scripts/sqlserver/copiar-dados.mjs
//
// Segurança: recusa um destino com dados, e corre tudo numa transação (se algo falhar, o destino fica vazio como estava).
import postgres from "postgres";
import mssql from "mssql";
import { readFileSync } from "node:fs";
import { lerLigacao } from "./ligar.mjs";

const { ORIGEM, DESTINO } = process.env;
if (!ORIGEM || !DESTINO) {
  console.error("Defina ORIGEM (postgres://…) e DESTINO (sqlserver://…).");
  process.exit(1);
}
const esquema = JSON.parse(readFileSync(new URL("../../src/lib/bd/esquema.json", import.meta.url), "utf8"));
const TABELAS = Object.keys(esquema.unicos);
// Colunas que ainda existem na origem mas que a app já não usa: a ligação ao login antigo do Supabase (sai com a migração 0006).
const IGNORADAS = { colaboradores: ["user_id"] };

// Tudo em texto, tal como o Postgres o escreve, para não perder casas decimais nem frações de segundo.
const pg = postgres(ORIGEM, { max: 1, max_pipeline: 1, prepare: false, onnotice: () => {}, ssl: /@(localhost|127\.)|host=\//.test(ORIGEM) ? false : "require" });
const pool = await new mssql.ConnectionPool(lerLigacao(DESTINO)).connect();
const nome = (t) => `[${t}]`;
let falhou = false;

const tx = new mssql.Transaction(pool);
try {
  const cols = (await pool.request().query(`
    SELECT t.name AS tabela, c.name AS coluna, c.is_identity AS ident, c.max_length AS tam, ty.name AS tipo
      FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id JOIN sys.types ty ON ty.user_type_id = c.user_type_id
     WHERE c.is_computed = 0 AND SCHEMA_NAME(t.schema_id) = 'dbo'`)).recordset;
  for (const t of TABELAS) {
    if (!cols.some((c) => c.tabela === t)) throw new Error(`Falta a tabela ${t} no destino: crie primeiro o esquema.`);
    const { n } = (await pool.request().query(`SELECT COUNT(*) AS n FROM ${nome(t)}`)).recordset[0];
    if (n) throw new Error(`O destino já tem dados (${t}: ${n} linhas). Não copiei nada.`);
  }

  await tx.begin();
  const pedido = () => new mssql.Request(tx);
  // Durante a cópia não se verificam as ligações entre tabelas nem correm os triggers; no fim verifica-se tudo.
  for (const t of TABELAS) await pedido().batch(`ALTER TABLE ${nome(t)} NOCHECK CONSTRAINT ALL; ALTER TABLE ${nome(t)} DISABLE TRIGGER ALL;`);

  const contagens = {};
  const somas = {}; // total de cada coluna com casas decimais: apanha valores arredondados na cópia
  await pg.begin("isolation level repeatable read read only", async (o) => {
    for (const t of TABELAS) {
      const cs = cols.filter((c) => c.tabela === t);
      const orig = await o`select column_name as c, data_type as t from information_schema.columns where table_schema = 'public' and table_name = ${t}`;
      const falta = orig.filter((x) => !cs.some((c) => c.coluna === x.c));
      const usar = cs.filter((c) => orig.some((x) => x.c === c.coluna));
      const calculada = await o`select column_name as c from information_schema.columns where table_schema = 'public' and table_name = ${t} and is_generated = 'ALWAYS'`;
      const perdidas = falta.filter((x) => !calculada.some((y) => y.c === x.c) && !IGNORADAS[t]?.includes(x.c));
      if (perdidas.length) throw new Error(`${t}: colunas que o destino não tem: ${perdidas.map((x) => x.c).join(", ")}`);
      const tipo = (c) => orig.find((x) => x.c === c.coluna).t;
      const sel = usar.map((c) => {
        const q = `"${c.coluna}"`;
        if (tipo(c) === "ARRAY") return `array_to_json(${q})::text as ${q}`;
        if (tipo(c) === "timestamp with time zone") return `to_char(${q} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') as ${q}`;
        if (tipo(c) === "boolean") return `(${q})::int::text as ${q}`;
        return `${q}::text as ${q}`;
      });
      const linhas = await o.unsafe(`select ${sel.join(", ")} from public."${t}"`);
      contagens[t] = linhas.length;
      for (const c of usar.filter((c) => tipo(c) === "numeric")) {
        const [{ s: v }] = await o`select coalesce(sum(${o(c.coluna)}), 0)::numeric(28, 6)::text as s from ${o(t)}`;
        (somas[t] ??= {})[c.coluna] = v;
      }
      const ident = usar.some((c) => c.ident);
      const lista = usar.map((c) => nome(c.coluna)).join(", ");
      for (let i = 0; i < linhas.length; i += 500) {
        await pedido().input("d", mssql.NVarChar(mssql.MAX), JSON.stringify(linhas.slice(i, i + 500))).query(`
          ${ident ? `SET IDENTITY_INSERT ${nome(t)} ON;` : ""}
          INSERT INTO ${nome(t)} (${lista}) SELECT ${lista}
            FROM OPENJSON(@d) WITH (${usar.map((c) => `${nome(c.coluna)} nvarchar(max) '$."${c.coluna}"'`).join(", ")});
          ${ident ? `SET IDENTITY_INSERT ${nome(t)} OFF;` : ""}`).catch((e) => {
          throw new Error(`${t}: ${e.message}`);
        });
      }
    }
  });

  for (const t of TABELAS) await pedido().batch(`ALTER TABLE ${nome(t)} WITH CHECK CHECK CONSTRAINT ALL; ALTER TABLE ${nome(t)} ENABLE TRIGGER ALL;`);
  let total = 0;
  for (const t of TABELAS) {
    const { n } = (await pedido().query(`SELECT COUNT(*) AS n FROM ${nome(t)}`)).recordset[0];
    if (n !== contagens[t]) throw new Error(`${t}: ${contagens[t]} linhas na origem e ${n} no destino`);
    for (const [c, v] of Object.entries(somas[t] ?? {})) {
      const { s: la } = (await pedido().query(`SELECT CAST(CAST(COALESCE(SUM(${nome(c)}), 0) AS decimal(28, 6)) AS varchar(40)) AS s FROM ${nome(t)}`)).recordset[0];
      if (la !== v) throw new Error(`${t}.${c}: soma ${v} na origem e ${la} no destino`);
    }
    total += n;
    if (n) console.log(`ok  ${t}: ${n}`);
  }
  await tx.commit();
  console.log(`Copiadas ${total} linhas de ${TABELAS.length} tabelas; as contagens e as somas dos valores coincidem.`);
} catch (e) {
  falhou = true;
  await tx.rollback().catch(() => {});
  console.error(`FALHOU, o destino ficou como estava: ${e.message}`);
} finally {
  await pg.end();
  await pool.close();
}
process.exit(falhou ? 1 : 0);
