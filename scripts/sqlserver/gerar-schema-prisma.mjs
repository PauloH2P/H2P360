#!/usr/bin/env node
// Gera prisma/schema.prisma (SQL Server) a partir das migrações Postgres, que continuam a ser a fonte de verdade.
//
// Passos (ver gerar-schema-prisma.sh):
//   1. aplica todas as migrações numa BD Postgres local (scripts/bd-teste-local.sh)
//   2. `prisma db pull` dessa BD para um schema Postgres temporário
//   3. este script converte esse schema para SQL Server
//
// Uso: node scripts/sqlserver/gerar-schema-prisma.mjs <schema-postgres.prisma> <saida.prisma>
//
// Conversões:
//   uuid -> UniqueIdentifier · timestamptz -> DateTime2 (UTC) · enum -> VarChar(30)
//   text -> NVarChar(60) em códigos (codigo, modulo, tipo…), NVarChar(450) se fizer parte de chave/índice, senão NVarChar(Max) para notas/descrições, NVarChar(1000) no resto
//   text[] -> NVarChar(Max) com uma lista JSON · jsonb -> NVarChar(Max) com JSON
//   gen_random_uuid() -> newid() · now() -> sysutcdatetime() · colunas calculadas -> prisma/sqlserver-extra.sql
//   UNIQUE em colunas opcionais e índices parciais/expressões -> prisma/sqlserver-extra.sql (índices filtrados),
//   porque no SQL Server um UNIQUE normal só aceita um NULL.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const src = relacoesParaLista(readFileSync(process.argv[2], "utf8"));

// Ligações em que o SQL Server recusa ON DELETE CASCADE/SET NULL por haver "vários caminhos" até à mesma tabela.
// Formato: "modelo.campo_da_relacao". Passam a NoAction (a app trata; colaboradores e obras desativam-se, não se apagam).
const SEM_CASCATA = new Set(
  (process.env.SEM_CASCATA ?? "").split(",").map((s) => s.trim()).filter(Boolean),
);

const modelos = new Set([...src.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]));
const INDICES_EXPRESSAO = { empresas: ["nome"], fornecedores: ["nome"], colaboradores: ["email"] };
const enums = {};
for (const m of src.matchAll(/^enum (\w+) \{([^}]*)\}/gm)) {
  enums[m[1]] = m[2].split("\n").map((s) => s.trim()).filter(Boolean);
}

const TEXTO_LONGO = /(notas|descricao|detalhe|observac|texto|conteudo|motivo|mensagem|morada|condicoes)/;
const CODIGO = /^(codigo|modulo|acao|ambito|tipo|\w+_codigo)$/;
const extra = []; // SQL a correr depois da migração Prisma
const out = [];

const blocos = src.split(/\n(?=model |enum |view |generator |datasource )/);
for (const bloco of blocos) {
  if (/^(generator|datasource|enum)/.test(bloco.trimStart())) continue;
  const mm = bloco.match(/^model (\w+) \{/m);
  if (!mm) continue;
  const modelo = mm[1];
  const linhas = bloco.split("\n").filter((l) => !/^\/\/\/ This (table|model) contains/.test(l));

  // campos que apontam para um código (artigos.unidade -> unidades_medida.codigo): têm de ter o mesmo tamanho
  const apontaCodigo = new Set();
  for (const l of linhas) {
    const r = l.match(/fields: \[([^\]]*)\], references: \[([^\]]*)\]/);
    if (!r) continue;
    const refs = r[2].split(",").map((c) => c.trim());
    r[1].split(",").forEach((c, i) => CODIGO.test(refs[i]) && apontaCodigo.add(c.trim()));
  }

  // campos que entram em chaves/índices (não podem ser NVarChar(Max))
  // campos com índices de expressão no Postgres (lower(nome)…), que o db pull não vê: ver prisma/sqlserver-extra.sql
  const indexados = new Set(INDICES_EXPRESSAO[modelo] ?? []);
  for (const l of linhas) {
    const b = l.match(/@@(id|unique|index)\(\[([^\]]*)\]/);
    if (b) b[2].split(",").forEach((c) => indexados.add(c.trim().replace(/\(.*$/, "")));
    const f = l.match(/^\s+(\w+)\s+\S+.*@(id|unique)\b/);
    if (f) indexados.add(f[1]);
    const rel = l.match(/@relation\([^)]*fields: \[([^\]]*)\]/);
    if (rel) rel[1].split(",").forEach((c) => indexados.add(c.trim()));
  }

  const opcionais = new Set(linhas.map((l) => l.match(/^\s+(\w+)\s+\w+\?/)?.[1]).filter(Boolean));

  const res = [];
  for (let l of linhas) {
    const f = l.match(/^(\s+)(\w+)(\s+)(\w+)(\[\])?(\?)?(.*)$/);
    if (!f || l.trim().startsWith("@@") || l.trim().startsWith("//")) {
      // @@unique / @@index com where: parcial -> índice filtrado em SQL
      const p = l.match(/^\s+@@(unique|index)\(\[([^\]]*)\],\s*map: "(\w+)",\s*where: raw\("(.*)"\)\)/);
      if (p) {
        extra.push(filtrado(modelo, p[3], p[2], p[4], p[1] === "unique"));
        continue;
      }
      // @@unique com colunas opcionais: o Postgres aceita NULL repetidos, o SQL Server não -> índice filtrado
      const u = l.match(/^\s+@@unique\(\[([^\]]*)\](?:, map: "(\w+)")?\)/);
      const cols = u?.[1].split(",").map((c) => c.trim()) ?? [];
      const nulas = cols.filter((c) => opcionais.has(c));
      if (nulas.length) {
        extra.push(filtrado(modelo, u[2] ?? `${modelo}_${cols.join("_")}_key`, u[1], nulas.map((c) => `${c} IS NOT NULL`).join(" AND "), true));
        continue;
      }
      res.push(l);
      continue;
    }
    let [, ind, nome, esp, tipo, lista, opc, resto] = f;
    const comentarios = [];

    // @unique(where: raw(...)) parcial, ou @unique num campo opcional -> índice filtrado
    const uw = resto.match(/\s*@unique\((?:map: "(\w+)", )?where: raw\("(.*?)"\)\)/);
    if (uw) {
      extra.push(filtrado(modelo, uw[1] ?? `${modelo}_${nome}_key`, nome, uw[2], true));
      resto = resto.replace(uw[0], "");
    } else if (opc && /@unique\b/.test(resto)) {
      const um = resto.match(/\s*@unique(\(map: "(\w+)"\))?/);
      extra.push(filtrado(modelo, um[2] ?? `${modelo}_${nome}_key`, nome, `${nome} IS NOT NULL`, true));
      resto = resto.replace(um[0], "");
    }

    if (enums[tipo]) {
      comentarios.push(enums[tipo].join(" | "));
      resto = resto.replace(/@default\((\w+)\)/, '@default("$1")');
      tipo = "String";
      resto += " @db.VarChar(30)";
    } else if (lista && !modelos.has(tipo)) {
      // listas -> JSON em texto
      comentarios.push(`lista JSON de ${tipo}`);
      resto = resto.replace(/@default\(\[(.*?)\]\)/, (_, v) => `@default("[${v.replace(/"/g, '\\"')}]")`);
      tipo = "String";
      lista = "";
      resto += " @db.NVarChar(Max)";
    } else if (tipo === "Json") {
      comentarios.push("JSON");
      tipo = "String";
      resto += " @db.NVarChar(Max)";
    } else if (tipo === "String" && !/@db\./.test(resto)) {
      // Códigos curtos: as chaves do SQL Server têm limite (900 bytes na PK, 1700 nos índices), 2 bytes por letra
      if (CODIGO.test(nome) || apontaCodigo.has(nome)) resto += " @db.NVarChar(60)";
      else if (nome === "funcionario") resto += " @db.NVarChar(200)"; // faz parte da PK de autos_horas_linhas
      else if (indexados.has(nome)) resto += " @db.NVarChar(450)";
      else if (TEXTO_LONGO.test(nome)) resto += " @db.NVarChar(Max)";
      else resto += " @db.NVarChar(1000)";
    }

    resto = resto
      .replace(/@db\.Uuid\b/, "@db.UniqueIdentifier")
      .replace(/@db\.Timestamptz\(\d\)/, "@db.DateTime2")
      .replace(/@db\.Timestamp\(\d\)/, "@db.DateTime2")
      // numeric sem casas definidas: no SQL Server seria decimal(18, 0) e arredondava tudo
      .replace(/@db\.Decimal(?!\()/, "@db.Decimal(18, 6)")
      .replace('@default(dbgenerated("gen_random_uuid()"))', '@default(dbgenerated("newid()"))')
      // CURRENT_TIMESTAMP (o que o Prisma usa para now()) é a hora local do servidor; as datas da app são todas em UTC
      .replace('@default(dbgenerated("CURRENT_DATE"))', '@default(dbgenerated("CAST(sysutcdatetime() AS date)"))')
      .replace("@default(now())", '@default(dbgenerated("sysutcdatetime()"))');

    // triggers set_updated_at do Postgres -> @updatedAt (o Prisma atualiza a data em cada update)
    if (/^(updated_at|atualizado_em)$/.test(nome) && tipo === "DateTime" && !/@updatedAt/.test(resto)) resto += " @updatedAt";

    const calc = resto.match(/\s*@default\(dbgenerated\("(.*?)"\)\)/);
    if (calc && !/^(newid\(\)|sysutcdatetime\(\)|CAST\(sysutcdatetime\(\) AS date\))$/.test(calc[1])) {
      comentarios.push("coluna calculada: ver prisma/sqlserver-extra.sql");
      resto = resto.replace(calc[0], "");
    }

    // Relações: no SQL Server não pode haver dois caminhos de cascata até à mesma tabela.
    // Regra: onUpdate sempre NoAction (as chaves são uuid e não mudam); onDelete SetNull/Restrict -> NoAction;
    // ligações a colaboradores -> NoAction (colaboradores desativam-se, não se apagam).
    // Só fica Cascade de pai para filho (ex.: encomenda -> linhas), e o ciclo final em corrigirCiclos() trata o resto.
    if (/@relation\([^)]*fields:/.test(resto)) {
      resto = resto.replace(/,?\s*onUpdate: \w+/, "").replace(/,?\s*onDelete: (SetNull|Restrict|NoAction|SetDefault)/, "");
      if (tipo === "colaboradores" || SEM_CASCATA.has(`${modelo}.${nome}`)) resto = resto.replace(/,?\s*onDelete: Cascade/, "");
      const cascata = /onDelete: Cascade/.test(resto);
      resto = resto.replace(/@relation\((.*?)\)(?=\s|$)/, (_, a) =>
        `@relation(${a}${cascata ? "" : ", onDelete: NoAction"}, onUpdate: NoAction)`);
    }

    res.push(`${ind}${nome}${esp}${tipo}${lista ?? ""}${opc ?? ""}${resto}${comentarios.length ? " // " + comentarios.join("; ") : ""}`);
  }
  out.push(res.join("\n").trim());
}

// Uma relação 1-1 cujo UNIQUE passa a índice filtrado deixa de ser 1-1 para o Prisma:
// o lado sem chave ("versoes versoes?") passa a lista. A unicidade continua garantida na BD.
function relacoesParaLista(txt) {
  const blocos = txt.split(/\n(?=(?:\/\/\/.*\n)*(?:model|enum|view|generator|datasource) )/);
  const nomeModelo = (b) => b.match(/^model (\w+) \{/m)?.[1];
  for (const bloco of blocos) {
    const modelo = nomeModelo(bloco);
    if (!modelo) continue;
    const semUnico = new Set();
    for (const l of bloco.split("\n")) {
      const f = l.match(/^\s+(\w+)\s+\w+(\?)?\s.*@unique\b/);
      if (f && (f[2] || /where: raw/.test(l))) semUnico.add(f[1]);
    }
    for (const l of bloco.split("\n")) {
      const r = l.match(/^\s+\w+\s+(\w+)\??\s+@relation\((?:"(\w+)", )?fields: \[(\w+)\]/);
      if (!r || !semUnico.has(r[3])) continue;
      const i = blocos.findIndex((b) => nomeModelo(b) === r[1]);
      blocos[i] = blocos[i]
        .split("\n")
        .map((x) => {
          const v = x.match(/^(\s+\w+\s+)(\w+)\?(\s.*)?$/);
          const rel = v?.[3]?.match(/@relation\("(\w+)"/)?.[1];
          return v && v[2] === modelo && !/fields:/.test(x) && rel === r[2] ? `${v[1]}${v[2]}[]${v[3] ?? ""}` : x;
        })
        .join("\n");
    }
  }
  return blocos.join("\n");
}

function filtrado(modelo, nomeIdx, cols, where, unico) {
  // traduz o essencial do Postgres para T-SQL
  const w = where
    .replace(/\(|\)/g, "")
    .replace(/\btrue\b/gi, "1")
    .replace(/\bfalse\b/gi, "0")
    .replace(/^\s*(\w+)\s*$/, "$1 = 1"); // coluna booleana sozinha
  return `CREATE ${unico ? "UNIQUE " : ""}INDEX [${nomeIdx}] ON [dbo].[${modelo}] (${cols
    .split(",")
    .map((c) => `[${c.trim()}]`)
    .join(", ")}) WHERE ${w};`;
}

const cabecalho = `// H2P360 — esquema para Microsoft SQL Server.
// GERADO por scripts/sqlserver/gerar-schema-prisma.sh a partir de supabase/migrations (fonte de verdade).
// Não editar à mão: alterar a migração Postgres e voltar a gerar.
// Índices filtrados, vistas e regras que o Prisma não exprime estão em prisma/sqlserver-extra.sql.
// Não há RLS no SQL Server: todas as regras de acesso estão na app (src/lib/permissoes.ts).

generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "sqlserver"
}
`;

const destino = process.argv[3];
writeFileSync(destino, cabecalho + "\n" + out.join("\n\n") + "\n");
corrigirCiclos(destino);
escreverEsquema(readFileSync(destino, "utf8"));
process.stdout.write(extra.join("\n") + "\n");

// Resumo do esquema para o tradutor de SQL (src/lib/bd/traduzir.ts): tipos por nome de coluna, colunas que podem
// estar vazias, chaves únicas e colunas de "última alteração".
function escreverEsquema(txt) {
  const tipos = {}, nulaveis = new Set(), unicos = {}, atualizado = {}, json = new Set();
  const conflito = new Set();
  for (const m of txt.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const chaves = [];
    for (const l of m[2].split("\n")) {
      const comp = l.match(/^\s+@@(?:id|unique)\(\[([^\]]*)\]/);
      if (comp) chaves.push(comp[1].split(",").map((c) => c.trim()));
      const f = l.match(/^\s+(\w+)\s+(String|Int|BigInt|Decimal|Float|Boolean|DateTime)(\?)?\s*(.*)$/);
      if (!f) continue;
      const [, col, tipo, opc, resto] = f;
      if (/@(id|unique)\b/.test(resto)) chaves.push([col]);
      if (opc) nulaveis.add(col);
      if (col === "updated_at") atualizado[m[1]] = col; // tabelas com o trigger set_updated_at
      if (/\/\/ .*JSON/.test(resto)) json.add(col);
      const t = /UniqueIdentifier/.test(resto) ? "uuid" : /@db\.Date\b(?!Time)/.test(resto) ? "data"
        : tipo === "DateTime" ? "instante" : tipo === "Boolean" ? "bit" : tipo === "String" ? "texto" : "numero";
      if (col !== "id" && tipos[col] && tipos[col] !== t) conflito.add(col);
      tipos[col] = t;
    }
    unicos[m[1]] = chaves;
  }
  for (const i of extra) {
    const m = i.match(/^CREATE UNIQUE INDEX \[\w+\] ON \[dbo\]\.\[(\w+)\] \(([^)]*)\)/);
    if (m) unicos[m[1]].push(m[2].split(",").map((c) => c.trim().replace(/[[\]]/g, "")));
  }
  for (const c of conflito) delete tipos[c];
  // "id" é uuid em quase todas as tabelas e número nos registos; tratado como uuid sai sempre em minúsculas, que serve aos dois
  tipos.id = "uuid";
  // Por tabela: [dependente, coluna, "c" apaga ou "n" põe a vazio, 1 se o SQL Server não o faz sozinho]
  const dependentes = {};
  for (const l of (process.env.APAGAR ?? "").split("\n").filter(Boolean)) {
    const [filha, col, pai, acao] = l.split(" ");
    const bloco = txt.match(new RegExp(`^model ${filha} \\{[\\s\\S]*?^\\}`, "m"))[0];
    const rel = bloco.split("\n").find((x) => x.includes(`fields: [${col}]`)) ?? "";
    (dependentes[pai] ??= []).push([filha, col, acao, /onDelete: Cascade/.test(rel) ? 0 : 1]);
  }
  writeFileSync("src/lib/bd/esquema.json", JSON.stringify({ tipos, nulaveis: [...nulaveis].sort(), json: [...json].sort(), unicos, atualizado, dependentes }, null, 1) + "\n");
}

// Pede ao Prisma para validar e, enquanto houver "multiple paths", tira a cascata das linhas indicadas.
function corrigirCiclos(ficheiro) {
  for (let volta = 0; volta < 20; volta++) {
    let erro = "";
    try {
      execSync(`npx prisma validate --schema ${ficheiro}`, { stdio: "pipe" });
      return;
    } catch (e) {
      erro = (e.stdout?.toString() ?? "") + (e.stderr?.toString() ?? "");
    }
    erro = erro.replace(/\x1b\[[0-9;]*m/g, "");
    const linhas = [...erro.matchAll(/multiple paths[\s\S]*?-->\s+\S+:(\d+)/g)].map((m) => Number(m[1]));
    if (!linhas.length) throw new Error("Schema inválido:\n" + erro);
    const txt = readFileSync(ficheiro, "utf8").split("\n");
    for (const n of new Set(linhas)) {
      txt[n - 1] = txt[n - 1].replace("onDelete: Cascade", "onDelete: NoAction") + (txt[n - 1].includes("//") ? "" : " // sem cascata no SQL Server");
    }
    writeFileSync(ficheiro, txt.join("\n"));
  }
  throw new Error("Não foi possível eliminar os ciclos de cascata.");
}
