import esquema from "./esquema.json";

/**
 * Traduz as consultas da app (escritas em SQL do Postgres) para T-SQL do SQL Server.
 *
 * Enquanto a app corre nas duas bases de dados, há uma só versão de cada consulta. O tradutor conhece
 * apenas a parte do Postgres que a app usa. O que não conhece dá erro (ErroTraducao), nunca passa em
 * silêncio: essas consultas escrevem-se à parte com `porMotor` (ver src/lib/db.ts).
 *
 * Os valores continuam a ir como parâmetros: no texto só há marcas $1, $2…, que passam a @p1, @p2…
 */
export class ErroTraducao extends Error {
  constructor(mensagem: string) {
    super(`SQL por converter para SQL Server: ${mensagem}`);
    this.name = "ErroTraducao";
  }
}

type No = { t: "id" | "num" | "str" | "par" | "op" | "grupo"; v: string; f?: No[] };
type Ctx = {
  /** Subconsulta: não pode ter ORDER BY sem limite. */
  dentro: boolean;
  /** Expressões com subconsultas que um agregado não aceita: passam para um CROSS APPLY do select. */
  aplicar?: string[];
  /** Select que alimenta um insert: os nomes das colunas não contam. */
  semMarca?: boolean;
  /** Em RETURNING: a tabela alterada passa a inserted/deleted. */
  retorno?: { nomes: Set<string>; pseudo: "inserted" | "deleted" };
  /** Partilhado por toda a consulta: colunas com JSON feitas em subconsultas, e o tipo da última subconsulta traduzida. */
  est: { json: Set<string>; tipo?: string; lista?: boolean };
};
type Operando = { sql: string; tipo?: string; lista?: boolean; intervalo?: { unidade: string; n: string } };

const META = esquema as unknown as {
  tipos: Record<string, string>;
  nulaveis: string[];
  json: string[];
  unicos: Record<string, string[][]>;
  atualizado: Record<string, string>;
  dependentes: Record<string, [tabela: string, coluna: string, acao: "c" | "n", falta: 0 | 1][]>;
};
const NULAVEIS = new Set(META.nulaveis);

// ---------- Leitura ----------

const OPERADORES = /^(?:->>|->|::|=>|<=|>=|<>|!=|\|\||[-+*/%=<>,;[\]])/;

function ler(texto: string): No[] {
  const pilha: No[][] = [[]];
  let i = 0;
  while (i < texto.length) {
    const r = texto.slice(i);
    let m: RegExpMatchArray | null;
    if ((m = r.match(/^(?:\s+|--[^\n]*|\/\*[\s\S]*?\*\/)/))) {
      i += m[0].length;
      continue;
    }
    const topo = pilha[pilha.length - 1];
    if (r[0] === "(") {
      pilha.push([]);
      i++;
    } else if (r[0] === ")") {
      if (pilha.length < 2) throw new ErroTraducao("parêntesis a mais");
      const f = pilha.pop()!;
      pilha[pilha.length - 1].push({ t: "par", v: "()", f });
      i++;
    } else if ((m = r.match(/^'(?:[^']|'')*'/))) {
      topo.push({ t: "str", v: m[0] });
      i += m[0].length;
    } else if ((m = r.match(/^\$\d+/)) || (m = r.match(/^\d+(?:\.\d+)?/))) {
      topo.push({ t: "num", v: m[0] });
      i += m[0].length;
    } else if ((m = r.match(/^(?:[\p{L}_][\p{L}\p{N}_]*|"[^"]+")(?:\s*\.\s*(?:[\p{L}_][\p{L}\p{N}_]*|"[^"]+"|\*))*/u))) {
      topo.push({ t: "id", v: m[0].replace(/\s*\.\s*/g, ".") });
      i += m[0].length;
    } else if ((m = r.match(OPERADORES))) {
      topo.push({ t: "op", v: m[0] });
      i += m[0].length;
    } else {
      throw new ErroTraducao(`símbolo inesperado perto de «${r.slice(0, 20)}»`);
    }
  }
  if (pilha.length !== 1) throw new ErroTraducao("parêntesis por fechar");
  return pilha[0];
}

const pal = (n: No | undefined) => (n?.t === "id" ? n.v.toLowerCase() : "");
const eOp = (n: No | undefined, v: string) => n?.t === "op" && n.v === v;
const texto = (ns: No[]): string => ns.map((n) => (n.t === "par" ? `(${texto(n.f!)})` : n.t === "grupo" ? texto(n.f!) : n.v)).join(" ");

function dividir(ns: No[], corta: (n: No) => boolean): No[][] {
  const out: No[][] = [[]];
  for (const n of ns) {
    if (corta(n)) out.push([]);
    else out[out.length - 1].push(n);
  }
  return out;
}
const porVirgula = (ns: No[]) => dividir(ns, (n) => eOp(n, ","));
const eConsulta = (ns: No[]) => ["select", "with", "insert", "update", "delete"].includes(pal(ns[0]));

/** Junta cada "case … end" num só nó, para os and/or/vírgulas lá dentro não contarem cá fora. */
function juntarCase(ns: No[]): No[] {
  const pilha: No[][] = [[]];
  for (const n of ns) {
    if (pal(n) === "case") pilha.push([n]);
    else if (pal(n) === "end" && pilha.length > 1) {
      const f = pilha.pop()!;
      pilha[pilha.length - 1].push({ t: "grupo", v: "case", f: f.slice(1) });
    } else pilha[pilha.length - 1].push(n);
  }
  if (pilha.length !== 1) throw new ErroTraducao("case sem end");
  return pilha[0];
}

// ---------- Nomes, tipos e datas ----------

const parte = (p: string) => (p === "*" ? "*" : `[${p.replace(/^"|"$/g, "")}]`);
const nome = (v: string) => v.replace(/^public\./i, "").split(".").map(parte).join(".");
const ultimaParte = (v: string) => v.split(".").pop()!.replace(/^"|"$/g, "").toLowerCase();

function coluna(v: string, c: Ctx): string {
  const r = c.retorno;
  if (r) {
    const p = v.split(".");
    if (p.length === 1) return `${r.pseudo}.${parte(p[0])}`;
    if (r.nomes.has(p[0].toLowerCase())) return `${r.pseudo}.${parte(p[1])}`;
  }
  return nome(v);
}

const TIPOS: Record<string, [sql: string, tipo: string]> = {
  int: ["int", "numero"], int4: ["int", "numero"], integer: ["int", "numero"], bigint: ["bigint", "numero"], int8: ["bigint", "numero"],
  float8: ["float", "numero"], float: ["float", "numero"], numeric: ["decimal(28, 8)", "numero"],
  text: ["nvarchar(max)", "texto"], uuid: ["uniqueidentifier", "uuid"], date: ["date", "data"],
  jsonb: ["nvarchar(max)", "json"], json: ["nvarchar(max)", "json"],
  timestamp: ["datetime2", "instante"], timestamptz: ["datetime2", "instante"], boolean: ["bit", "bit"],
};

function converter(o: Operando, tipo: string): Operando {
  const t = TIPOS[tipo];
  if (!t) throw new ErroTraducao(`conversão ::${tipo}`);
  if (tipo === "text") {
    // Tal como no Postgres: uuid em minúsculas e datas em AAAA-MM-DD.
    if (o.tipo === "uuid") return { sql: `LOWER(CONVERT(nvarchar(36), ${o.sql}))`, tipo: "texto" };
    if (o.tipo === "data") return { sql: `CONVERT(nvarchar(10), ${o.sql}, 23)`, tipo: "texto" };
  }
  // "2026-12-28T08:30": com o T o SQL Server exige os segundos
  if (tipo === "timestamp") return { sql: `CAST(REPLACE(${o.sql}, 'T', ' ') AS datetime2)`, tipo: t[1] };
  return { sql: `CAST(${o.sql} AS ${t[0]})`, tipo: t[1] };
}

const UNIDADES: Record<string, string> = {
  second: "second", sec: "second", minute: "minute", min: "minute", hour: "hour", day: "day", week: "week", month: "month", year: "year",
};
function unidade(u: string) {
  const s = UNIDADES[u.toLowerCase().replace(/s$/, "")];
  if (!s) throw new ErroTraducao(`intervalo em ${u}`);
  return s;
}

// ---------- Expressões ----------

const COMPARADORES = new Set(["=", "<>", "!=", "<", ">", "<=", ">="]);
const eLogico = (n: No) =>
  (n.t === "op" && COMPARADORES.has(n.v)) || ["and", "or", "not", "exists", "is", "in", "like", "ilike", "between"].includes(pal(n));

/** Condição (where, on, having, when). No SQL Server um booleano sozinho não é uma condição. */
function condicao(ns0: No[], c: Ctx): string {
  const ns = juntarCase(ns0);
  if (!ns.length) throw new ErroTraducao("condição vazia");
  const ou = dividir(ns, (n) => pal(n) === "or");
  if (ou.length > 1) return ou.map((x) => condicao(x, c)).join(" OR ");

  // "between a and b": este and não separa condições
  const e: No[][] = [[]];
  let entre = false;
  for (const n of ns) {
    const p = pal(n);
    if (p === "between") entre = true;
    if (p === "and" && !entre) e.push([]);
    else {
      if (p === "and") entre = false;
      e[e.length - 1].push(n);
    }
  }
  if (e.length > 1) return e.map((x) => condicao(x, c)).join(" AND ");
  if (pal(ns[0]) === "not") return `NOT (${condicao(ns.slice(1), c)})`;
  if (pal(ns[0]) === "exists" && ns[1]?.t === "par" && ns.length === 2) return `EXISTS (${consulta(ns[1].f!, { ...c, dentro: true })})`;
  if (ns.length === 1 && ns[0].t === "par" && !eConsulta(ns[0].f!)) return `(${condicao(ns[0].f!, c)})`;
  if (ns.length === 1 && pal(ns[0]) === "true") return "1 = 1";
  if (ns.length === 1 && pal(ns[0]) === "false") return "1 = 0";

  const i = ns.findIndex((n) => eLogico(n));
  if (i < 0) return `${valor(ns, c)} = 1`;
  let nao = false;
  let esq = ns.slice(0, i);
  let op = ns[i].t === "op" ? ns[i].v : pal(ns[i]);
  let dir = ns.slice(i + 1);
  if (op === "not") {
    nao = true;
    op = pal(dir[0]);
    dir = dir.slice(1);
  }
  const N = nao ? "NOT " : "";
  if (!esq.length) throw new ErroTraducao(`condição «${texto(ns)}»`);
  esq = [...esq];

  if (op === "is") {
    let neg = "";
    if (pal(dir[0]) === "not") {
      neg = "NOT ";
      dir = dir.slice(1);
    }
    if (pal(dir[0]) === "null" && dir.length === 1) return `${valor(esq, c)} IS ${neg}NULL`;
    if (pal(dir[0]) === "distinct" && pal(dir[1]) === "from") return `${valor(esq, c)} IS ${neg}DISTINCT FROM ${valor(dir.slice(2), c)}`;
    if (pal(dir[0]) === "true") return neg ? `ISNULL(${valor(esq, c)}, 0) = 0` : `${valor(esq, c)} = 1`;
    if (pal(dir[0]) === "false") return neg ? `ISNULL(${valor(esq, c)}, 1) = 1` : `${valor(esq, c)} = 0`;
    throw new ErroTraducao(`«${texto(ns)}»`);
  }
  if (op === "in") {
    if (dir.length !== 1 || dir[0].t !== "par") throw new ErroTraducao(`«${texto(ns)}»`);
    const f = dir[0].f!;
    const lista = eConsulta(f) ? consulta(f, { ...c, dentro: true }) : porVirgula(f).map((x) => valor(x, c)).join(", ");
    return `${valor(esq, c)} ${N}IN (${lista})`;
  }
  if (op === "like" || op === "ilike") {
    // A comparação já não distingue maiúsculas (collation CI). O Postgres usa \ como escape e não trata [ de forma especial.
    return `${valor(esq, c)} ${N}LIKE REPLACE(${valor(dir, c)}, '[', '\\[') ESCAPE '\\'`;
  }
  if (op === "between") {
    const j = dir.findIndex((n) => pal(n) === "and");
    return `${valor(esq, c)} ${N}BETWEEN ${valor(dir.slice(0, j), c)} AND ${valor(dir.slice(j + 1), c)}`;
  }
  // Lista vazia: '{}' no Postgres, [] em JSON
  if (op === "=" && texto(dir) === "'{}'" && esq.length === 1 && META.json.includes(ultimaParte(esq[0].v))) return `${valor(esq, c)} = N'[]'`;
  if (nao || !COMPARADORES.has(op)) throw new ErroTraducao(`«${texto(ns)}»`);
  // x = any(lista): a lista chega como texto JSON (parâmetro ou coluna)
  if (pal(dir[0]) === "any" && dir[1]?.t === "par" && dir.length === 2) {
    if (op !== "=") throw new ErroTraducao(`«${op} any»`);
    const f = dir[1].f!;
    if (eConsulta(f)) return `${valor(esq, c)} IN (${consulta(f, { ...c, dentro: true })})`;
    return `${valor(esq, c)} IN (SELECT ${lista(f, c)})`;
  }
  if (pal(dir[0]) === "all" && dir[1]?.t === "par" && dir.length === 2) {
    if (op !== "<>" && op !== "!=") throw new ErroTraducao(`«${op} all»`);
    return `${valor(esq, c)} NOT IN (SELECT ${lista(dir[1].f!, c)})`;
  }
  return `${valor(esq, c)} ${op === "!=" ? "<>" : op} ${valor(dir, c)}`;
}

/** "$1::uuid[]" ou uma coluna com uma lista -> valores lidos do JSON. */
function lista(f: No[], c: Ctx): string {
  const i = f.findIndex((n) => eOp(n, "::"));
  const tipo = i < 0 ? "text" : pal(f[i + 1]);
  const base = i < 0 ? f : f.slice(0, i);
  if (i >= 0 && !(eOp(f[i + 2], "[") && eOp(f[i + 3], "]") && f.length === i + 4)) throw new ErroTraducao(`lista «${texto(f)}»`);
  const v = tipo === "text" ? "[value]" : `CAST([value] AS ${(TIPOS[tipo] ?? [])[0] ?? erro(`lista de ${tipo}`)})`;
  return `${v} FROM OPENJSON(${valor(base, c)})`;
}
function erro(m: string): never {
  throw new ErroTraducao(m);
}

const valor = (ns: No[], c: Ctx) => operacao(ns, c).sql;

/** Expressão com valor. Uma comparação usada como valor passa a CASE … (bit). */
function operacao(ns0: No[], c: Ctx): Operando {
  const ns = juntarCase(ns0);
  if (!ns.length) throw new ErroTraducao("expressão vazia");
  if (ns.some(eLogico)) return { sql: `CAST(CASE WHEN ${condicao(ns, c)} THEN 1 ELSE 0 END AS bit)`, tipo: "bit" };

  let i = 0;
  const primario = (): Operando => {
    const n = ns[i++];
    if (!n) throw new ErroTraducao(`expressão incompleta «${texto(ns)}»`);
    if (n.t === "op" && (n.v === "-" || n.v === "+")) {
      const o = primario();
      return { sql: `${n.v}${o.sql}`, tipo: "numero" };
    }
    let o: Operando;
    if (n.t === "num") o = n.v[0] === "$" ? { sql: `@p${n.v.slice(1)}` } : { sql: n.v, tipo: "numero" };
    else if (n.t === "str") o = { sql: `N${n.v}`, tipo: "texto" };
    else if (n.t === "grupo") o = caso(n.f!, c);
    else if (n.t === "par") {
      if (eConsulta(n.f!)) {
        const q = consulta(n.f!, { ...c, dentro: true });
        o = { sql: `(${q})`, tipo: c.est.tipo, lista: c.est.lista };
      }
      else {
        const x = operacao(n.f!, c);
        o = { ...x, sql: `(${x.sql})` };
      }
    } else if (n.t === "id") {
      const p = pal(n);
      if (p === "interval" && ns[i]?.t === "str") {
        const m = ns[i++].v.match(/^'(\d+)\s*([a-z]+)'$/i) ?? erro("intervalo");
        return { sql: "", intervalo: { unidade: unidade(m[2]), n: m[1] } };
      }
      if (p === "true" || p === "false") o = { sql: p === "true" ? "CAST(1 AS bit)" : "CAST(0 AS bit)", tipo: "bit" };
      else if (p === "null") o = { sql: "NULL" };
      else if (p === "current_date") o = { sql: "CAST(SYSUTCDATETIME() AS date)", tipo: "data" };
      else if (ns[i]?.t === "par") {
        o = funcao(p, ns[i++].f!, c);
        if (pal(ns[i]) === "filter" && ns[i + 1]?.t === "par") {
          const filtro = ns[i + 1].f!;
          i += 2;
          o = agregadoFiltrado(p, ns[i - 3].f!, filtro.slice(1), c);
        }
        if (pal(ns[i]) === "over" && ns[i + 1]?.t === "par") {
          o = { ...o, sql: `${o.sql} OVER (${janela(ns[i + 1].f!, c)})` };
          i += 2;
        }
      } else o = { sql: coluna(n.v, c), tipo: c.est.json.has(ultimaParte(n.v)) ? "json" : META.tipos[ultimaParte(n.v)] };
    } else throw new ErroTraducao(`«${texto(ns)}»`);

    while (eOp(ns[i], "::")) {
      const t = pal(ns[i + 1]);
      i += 2;
      if (ns[i]?.t === "par") {
        const p = texto(ns[i++].f!);
        o = { sql: `CAST(${o.sql} AS decimal(${p}))`, tipo: "numero" };
      } else if (eOp(ns[i], "[")) throw new ErroTraducao(`«::${t}[]» fora de any()`);
      else o = converter(o, t);
    }
    return o;
  };

  let r = primario();
  if (r.intervalo && i < ns.length) throw new ErroTraducao("intervalo no início da expressão");
  while (i < ns.length) {
    const n = ns[i++];
    if (n.t !== "op" || !["+", "-", "*", "/", "%", "||"].includes(n.v)) throw new ErroTraducao(`«${n.v}» em «${texto(ns)}»`);
    const o = primario();
    if (o.intervalo) {
      if (n.v !== "+" && n.v !== "-") throw new ErroTraducao("intervalo");
      r = { sql: `DATEADD(${o.intervalo.unidade}, ${n.v === "-" ? `-(${o.intervalo.n})` : o.intervalo.n}, ${r.sql})`, tipo: r.tipo === "data" ? "data" : "instante" };
    } else if (n.v === "||") {
      const t = (x: Operando) => (x.tipo === "texto" || (!x.tipo && /^@p\d+$/.test(x.sql)) ? x.sql : converter(x, "text").sql);
      r = { sql: `${t(r)} + ${t(o)}`, tipo: "texto" };
    } else if (r.tipo === "data" && n.v === "-" && o.tipo === "data") {
      r = { sql: `DATEDIFF(day, ${o.sql}, ${r.sql})`, tipo: "numero" };
    } else if (r.tipo === "data" && (n.v === "+" || n.v === "-")) {
      r = { sql: `DATEADD(day, ${n.v === "-" ? `-(${o.sql})` : o.sql}, ${r.sql})`, tipo: "data" };
    } else r = { sql: `${r.sql} ${n.v} ${o.sql}`, tipo: r.tipo === "numero" || o.tipo === "numero" ? "numero" : undefined };
  }
  return r;
}

function caso(f: No[], c: Ctx): Operando {
  let out = "CASE";
  let tipo: string | undefined;
  const ramo = (x: No[]) => {
    const o = operacao(x, c);
    if (o.tipo === "json") tipo = "json";
    return o.sql;
  };
  let i = 0;
  const ate = (...ps: string[]) => {
    const a = i;
    while (i < f.length && !ps.includes(pal(f[i]))) i++;
    return f.slice(a, i);
  };
  const base = ate("when");
  if (base.length) out += ` ${valor(base, c)}`;
  while (i < f.length) {
    const p = pal(f[i++]);
    if (p === "when") {
      const cond = ate("then");
      i++;
      out += ` WHEN ${base.length ? valor(cond, c) : condicao(cond, c)} THEN ${ramo(ate("when", "else"))}`;
    } else out += ` ELSE ${ramo(ate())}`;
  }
  return { sql: `${out} END`, tipo };
}

/** Um valor escrito em JSON (para juntar listas com STRING_AGG). */
function emJson(o: Operando): string {
  if (o.tipo === "json") return o.sql;
  if (o.tipo === "numero") return `CAST(${o.sql} AS nvarchar(max))`;
  const t = o.tipo === "uuid" || o.tipo === "data" ? converter(o, "text").sql : o.tipo === "texto" ? o.sql : erro(`JSON de um valor do tipo ${o.tipo ?? "desconhecido"}`);
  return `'"' + STRING_ESCAPE(CAST(${t} AS nvarchar(max)), 'json') + '"'`;
}
const juntarJson = (o: Operando, ordenar: string, distinto = false) => {
  if (distinto) throw new ErroTraducao("agregado de lista com distinct");
  return `'[' + STRING_AGG(CAST(${emJson(o)} AS nvarchar(max)), ',')${ordenar ? ` WITHIN GROUP (ORDER BY ${ordenar})` : ""} + ']'`;
};

/** O SQL Server não agrega expressões com subconsultas: calcula-se antes, linha a linha. */
function aparte(o: Operando, c: Ctx): Operando {
  if (!/\bSELECT\b/.test(o.sql) || !c.aplicar) return o;
  const n = `j${c.aplicar.length}`;
  c.aplicar.push(` CROSS APPLY (SELECT ${o.sql} AS [v]) AS [${n}]`);
  return { ...o, sql: `[${n}].[v]` };
}

/** array(select x from … order by x) -> lista em JSON. */
function listaDeConsulta(f: No[], c: Ctx): string {
  const io = f.findIndex((n, k) => pal(n) === "order" && pal(f[k + 1]) === "by");
  const base = io < 0 ? f : f.slice(0, io);
  const q = consulta(base, { ...c, dentro: true });
  const tipo = c.est.tipo;
  let ordenar = "";
  if (io >= 0) {
    const o = texto(f.slice(io + 2));
    const item = base.slice(pal(base[1]) === "distinct" ? 2 : 1);
    const fim = item.findIndex((n) => pal(n) === "from");
    if (o !== "1" && o !== texto(item.slice(0, fim))) throw new ErroTraducao("array(select …) ordenado por outra coluna");
    ordenar = "[v]";
  }
  // O nome da coluna vem de fora, por isso a de dentro pode não ter nome
  return `COALESCE((SELECT ${juntarJson({ sql: "[v]", tipo }, ordenar)} FROM (${q}) AS [q]([v])), '[]')`;
}

function janela(f: No[], c: Ctx): string {
  const io = f.findIndex((n, k) => pal(n) === "order" && pal(f[k + 1]) === "by");
  const p = io < 0 ? f : f.slice(0, io);
  const out: string[] = [];
  if (p.length) {
    if (pal(p[0]) !== "partition") throw new ErroTraducao(`janela «${texto(f)}»`);
    out.push(`PARTITION BY ${porVirgula(p.slice(2)).map((x) => valor(x, c)).join(", ")}`);
  }
  if (io >= 0) out.push(`ORDER BY ${ordem(f.slice(io + 2), c, new Set())}`);
  return out.join(" ");
}

function agregadoFiltrado(f: string, args: No[], filtro: No[], c: Ctx): Operando {
  const cond = condicao(filtro, c);
  if (f === "count" && args.length === 1 && eOp(args[0], "*")) return { sql: `COUNT(CASE WHEN ${cond} THEN 1 END)`, tipo: "numero" };
  if (!["count", "sum", "min", "max", "avg"].includes(f)) throw new ErroTraducao(`${f}() filter`);
  const d = pal(args[0]) === "distinct";
  return { sql: `${f.toUpperCase()}(${d ? "DISTINCT " : ""}CASE WHEN ${cond} THEN ${valor(d ? args.slice(1) : args, c)} END)`, tipo: "numero" };
}

const FORMATOS: Record<string, string> = { "yyyy-mm-dd": "yyyy-MM-dd", "yyyy-mm": "yyyy-MM", yyyy: "yyyy", 'yyyy-mm-dd"t"hh24:mi': "yyyy-MM-ddTHH:mm" };
/** Funções com o mesmo nome e os mesmos argumentos. */
const IGUAIS: Record<string, string | undefined> = {
  coalesce: undefined, nullif: undefined, abs: "numero", floor: "numero", greatest: undefined, least: undefined, lower: "texto", upper: "texto",
  replace: "texto", left: "texto", right: "texto", concat: "texto", concat_ws: "texto", row_number: "numero", rank: "numero", power: "numero",
};

function funcao(f: string, args: No[], c: Ctx): Operando {
  const a = args.length ? porVirgula(args) : [];
  const v = (k: number) => valor(a[k] ?? erro(`${f}() sem argumentos`), c);
  if (f === "coalesce" && a.length === 2) {
    const x = operacao(a[0], c);
    // coalesce(array_agg(…), '{}'): a lista vazia do Postgres é [] em JSON
    if (x.tipo === "json") return { sql: `COALESCE(${x.sql}, ${x.lista && texto(a[1]) === "'{}'" ? "'[]'" : v(1)})`, tipo: "json" };
  }
  if (f in IGUAIS) return { sql: `${f.toUpperCase()}(${a.map((x) => valor(x, c)).join(", ")})`, tipo: IGUAIS[f] ?? (a.length ? operacao(a[0], c).tipo : undefined) };
  switch (f) {
    case "now": return { sql: "SYSUTCDATETIME()", tipo: "instante" };
    case "gen_random_uuid": return { sql: "NEWID()", tipo: "uuid" };
    case "length": case "char_length": return { sql: `LEN(${v(0)})`, tipo: "numero" };
    case "btrim": case "trim": return { sql: `TRIM(${v(0)})`, tipo: "texto" };
    case "ceil": return { sql: `CEILING(${v(0)})`, tipo: "numero" };
    case "round": return { sql: `ROUND(${v(0)}, ${a[1] ? v(1) : "0"})`, tipo: "numero" };
    case "lpad": return { sql: `RIGHT(REPLICATE(${v(2)}, ${v(1)}) + CAST(${v(0)} AS nvarchar(4000)), ${v(1)})`, tipo: "texto" };
    case "count": {
      if (args.length === 1 && eOp(args[0], "*")) return { sql: "COUNT(*)", tipo: "numero" };
      const d = pal(args[0]) === "distinct";
      return { sql: `COUNT(${d ? "DISTINCT " : ""}${valor(d ? args.slice(1) : args, c)})`, tipo: "numero" };
    }
    case "sum": case "avg": return { sql: `${f.toUpperCase()}(${v(0)})`, tipo: "numero" };
    case "min": case "max": return { sql: `${f.toUpperCase()}(${v(0)})`, tipo: operacao(a[0], c).tipo };
    case "make_interval": {
      if (a.length !== 1 || !eOp(a[0][1], "=>")) throw new ErroTraducao("make_interval");
      return { sql: "", intervalo: { unidade: unidade(pal(a[0][0])), n: valor(a[0].slice(2), c) } };
    }
    case "date_trunc": {
      const x = operacao(a[1], c);
      return { sql: `DATETRUNC(${unidade(a[0][0].v.replace(/'/g, ""))}, ${x.sql})`, tipo: x.tipo };
    }
    case "extract": {
      if (pal(args[1]) !== "from") throw new ErroTraducao("extract");
      return { sql: `DATEPART(${unidade(args[0].v)}, ${valor(args.slice(2), c)})`, tipo: "numero" };
    }
    case "to_char": {
      const fmt = FORMATOS[(a[1]?.[0]?.t === "str" ? a[1][0].v.slice(1, -1) : "").toLowerCase()] ?? erro(`to_char com o formato ${texto(a[1] ?? [])}`);
      return { sql: `FORMAT(${v(0)}, '${fmt}', 'en-US')`, tipo: "texto" };
    }
    case "json_build_object": case "jsonb_build_object": {
      const pares: string[] = [];
      for (let k = 0; k < a.length; k += 2) {
        const o = operacao(a[k + 1] ?? erro(f), c);
        // Sem isto os uuid sairiam em maiúsculas
        pares.push(`${v(k)}: ${o.tipo === "uuid" ? converter(o, "text").sql : o.tipo === "json" ? `JSON_QUERY(${o.sql})` : o.sql}`);
      }
      return { sql: `JSON_OBJECT(${pares.join(", ")})`, tipo: "json" };
    }
    case "json_agg": case "jsonb_agg": case "array_agg": {
      const io = args.findIndex((n, k) => pal(n) === "order" && pal(args[k + 1]) === "by");
      const x = io < 0 ? args : args.slice(0, io);
      if (pal(x[0]) === "distinct") throw new ErroTraducao(`${f}(distinct)`);
      return { sql: juntarJson(aparte(operacao(x, c), c), io < 0 ? "" : ordem(args.slice(io + 2), c, new Set())), tipo: "json", lista: f === "array_agg" };
    }
    case "jsonb_object_agg": case "json_object_agg": {
      const k = operacao(a[0], c);
      const chave = k.tipo === "uuid" ? converter(k, "text").sql : k.sql;
      return { sql: `'{' + STRING_AGG(CAST('"' + STRING_ESCAPE(${chave}, 'json') + '":' + ${`COALESCE(${emJson(operacao(a[1], c))}, 'null')`} AS nvarchar(max)), ',') + '}'`, tipo: "json" };
    }
    case "json_array_length": case "jsonb_array_length": return { sql: `(SELECT COUNT(*) FROM OPENJSON(${v(0)}))`, tipo: "numero" };
    case "array": return { sql: listaDeConsulta(args, c), tipo: "json" };
    case "string_agg": {
      const io = args.findIndex((n, k) => pal(n) === "order" && pal(args[k + 1]) === "by");
      const [x, sep] = porVirgula(io < 0 ? args : args.slice(0, io));
      const o = io < 0 ? "" : ` WITHIN GROUP (ORDER BY ${ordem(args.slice(io + 2), c, new Set())})`;
      return { sql: `STRING_AGG(CAST(${valor(x, c)} AS nvarchar(max)), ${valor(sep, c)})${o}`, tipo: "texto" };
    }
  }
  throw new ErroTraducao(`função ${f}()`);
}

// ---------- Consultas ----------

/** Por omissão o Postgres põe os vazios no fim (ou no início, com desc); o SQL Server faz ao contrário. */
function ordem(ns: No[], c: Ctx, sinonimos: Set<string>, semVazios = false): string {
  return porVirgula(ns).map((item) => {
    let x = juntarCase(item);
    let vazios = "";
    if (pal(x[x.length - 2]) === "nulls") {
      vazios = pal(x[x.length - 1]);
      x = x.slice(0, -2);
    }
    const dir = pal(x[x.length - 1]);
    const desc = dir === "desc";
    if (desc || dir === "asc") x = x.slice(0, -1);
    const e = valor(x, c);
    const col = x.length === 1 && x[0].t === "id" ? x[0].v.toLowerCase() : "";
    const sinonimo = !!col && !col.includes(".") && sinonimos.has(col);
    const simples = !!col && NULAVEIS.has(ultimaParte(col));
    const r = `${e}${desc ? " DESC" : ""}`;
    if (vazios ? sinonimo && !semVazios : sinonimo || !simples || semVazios) {
      if (vazios) throw new ErroTraducao(`nulls ${vazios} num nome dado no select`);
      return r;
    }
    if (semVazios) throw new ErroTraducao(`nulls ${vazios} com distinct ou union`);
    const primeiro = vazios ? vazios === "first" : desc;
    // O SQL Server já põe os vazios no início (asc) e no fim (desc)
    if (primeiro !== desc) return r;
    return `CASE WHEN ${e} IS NULL THEN ${primeiro ? "0 ELSE 1" : "1 ELSE 0"} END, ${r}`;
  }).join(", ");
}

/** Prefixo no nome das colunas que levam JSON (a ligação tira-o). */
export const MARCA_JSON = "json:";
const CLAUSULAS = ["from", "where", "group", "having", "order", "limit", "offset", "for"];

function consulta(ns: No[], c: Ctx): string {
  const p = pal(ns[0]);
  if (p === "with") {
    let i = pal(ns[1]) === "recursive" ? 2 : 1;
    const partes: string[] = [];
    for (;;) {
      const n = ns[i++];
      const cols = ns[i]?.t === "par" ? ` ${parenteses(ns[i++])}` : "";
      if (pal(ns[i]) !== "as" || ns[i + 1]?.t !== "par") throw new ErroTraducao("with");
      if (pal(ns[i + 1].f![0]) !== "select") throw new ErroTraducao("with que altera dados");
      partes.push(`${nome(n.v)}${cols} AS (${consulta(ns[i + 1].f!, { ...c, dentro: true })})`);
      i += 2;
      if (!eOp(ns[i], ",")) break;
      i++;
    }
    return `WITH ${partes.join(", ")} ${consulta(ns.slice(i), c)}`;
  }
  if (p === "insert") return inserir(ns, c);
  if (p === "update") return alterar(ns, c);
  if (p === "delete") return apagar(ns, c);
  if (p !== "select") throw new ErroTraducao(`«${texto(ns).slice(0, 60)}»`);

  const partes: { junta: string; ns: No[] }[] = [{ junta: "", ns: [] }];
  for (let i = 0; i < ns.length; i++) {
    const x = pal(ns[i]);
    if (["union", "intersect", "except"].includes(x)) {
      const todos = pal(ns[i + 1]) === "all";
      if (todos) i++;
      partes.push({ junta: `${x.toUpperCase()}${todos ? " ALL" : ""}`, ns: [] });
    } else partes[partes.length - 1].ns.push(ns[i]);
  }
  const uniao = partes.length > 1;
  return partes.map((x) => `${x.junta ? ` ${x.junta} ` : ""}${selecionar(x.ns, c, uniao)}`).join("");
}
const parenteses = (n: No) => `(${porVirgula(n.f!).map((x) => nome(x[0].v)).join(", ")})`;

function itemSelect(it: No[], c: Ctx): { expr: string; alias?: string; implicito?: string; ns: No[]; tipo?: string; lista?: boolean } {
  const k = juntarCase(it);
  const val = (x: No[]) => {
    const o = operacao(x, c);
    return { expr: o.sql, tipo: o.tipo, lista: o.lista };
  };
  const n = k.length;
  if (n >= 3 && pal(k[n - 2]) === "as") return { ...val(k.slice(0, -2)), alias: k[n - 1].v, ns: k.slice(0, -2) };
  if (n >= 2 && k[n - 1].t === "id" && k[n - 2].t !== "op" && !eLogico(k[n - 2]) && !["null", "true", "false"].includes(pal(k[n - 1]))) {
    return { ...val(k.slice(0, -1)), alias: k[n - 1].v, ns: k.slice(0, -1) };
  }
  if (n === 1 && eOp(k[0], "*")) return { expr: c.retorno ? `${c.retorno.pseudo}.*` : "*", ns: k };
  // Sem nome dado, o Postgres chama à coluna "perfil::text" perfil, e a count(*) count
  const implicito = n > 1 && k[0].t === "id" && (k[1].t === "par" ? k.length === 2 || eOp(k[2], "::") : eOp(k[1], "::")) &&
    k.slice(1).every((x) => x.t !== "op" || x.v === "::") ? ultimaParte(k[0].v) : undefined;
  return { ...val(k), implicito, ns: k };
}
const escrever = (i: { expr: string; alias?: string; implicito?: string }) => `${i.expr}${i.alias ?? i.implicito ? ` AS ${nome((i.alias ?? i.implicito)!)}` : ""}`;

function selecionar(ns0: No[], c0: Ctx, uniao: boolean): string {
  const c: Ctx = { ...c0, aplicar: [] };
  const ns = juntarCase(ns0);
  const cl: Record<string, No[]> = {};
  let atual = "select";
  cl.select = [];
  for (let i = 1; i < ns.length; i++) {
    const p = pal(ns[i]);
    // "is distinct from": este from não é cláusula
    if (CLAUSULAS.includes(p) && !(p === "from" && pal(ns[i - 1]) === "distinct")) {
      atual = p;
      cl[p] = [];
      if (p === "group" || p === "order") i++;
    } else cl[atual].push(ns[i]);
  }
  const distinto = pal(cl.select[0]) === "distinct";
  if (distinto && pal(cl.select[1]) === "on") return distintoEm(ns, cl, c);
  let trancar: Set<string> | "todas" | undefined;
  if (cl.for) {
    if (pal(cl.for[0]) !== "update") throw new ErroTraducao(`for ${texto(cl.for)}`);
    if (cl.for.length === 1) trancar = "todas";
    else if (pal(cl.for[1]) === "of") trancar = new Set(porVirgula(cl.for.slice(2)).map((x) => (x.length === 1 ? pal(x[0]) : erro("for update of"))));
    else throw new ErroTraducao(`for ${texto(cl.for)}`);
  }
  // O from primeiro: diz que colunas das subconsultas trazem JSON
  const de = cl.from ? ` FROM ${origem(cl.from, c, trancar)}` : "";
  const itens = porVirgula(distinto ? cl.select.slice(1) : cl.select).map((x) => itemSelect(x, c));
  for (const i of itens) {
    if (i.tipo !== "json") continue;
    const n = i.alias ?? i.implicito ?? ultimaParte(i.ns[i.ns.length - 1].v);
    if (c.dentro) c.est.json.add(n.toLowerCase());
    else if (!c.semMarca) i.alias = MARCA_JSON + n.replace(/"/g, ""); // a ligação lê estas colunas como JSON e tira a marca
  }

  let out = `SELECT ${distinto ? "DISTINCT " : ""}${itens.map(escrever).join(", ")}`;
  out += de + c.aplicar!.join("");
  if (cl.where) out += ` WHERE ${condicao(cl.where, c)}`;
  if (cl.group) {
    // "group by 1" não existe no SQL Server: repete-se a expressão
    const g = porVirgula(cl.group).map((x) => {
      if (x.length === 1 && x[0].t === "num" && x[0].v[0] !== "$") return itens[Number(x[0].v) - 1]?.expr ?? erro("group by");
      const s = x.length === 1 && x[0].t === "id" ? itens.find((it) => it.alias?.toLowerCase() === pal(x[0]) && it.ns.length > 1) : undefined;
      return s ? s.expr : valor(x, c);
    });
    out += ` GROUP BY ${g.join(", ")}`;
  }
  if (cl.having) out += ` HAVING ${condicao(cl.having, c)}`;
  const limitar = cl.limit || cl.offset;
  if (cl.order && (limitar || !c.dentro)) {
    const nomes = new Set(itens.filter((i) => i.alias && !(i.ns.length === 1 && ultimaParte(i.ns[0].v) === i.alias.toLowerCase())).map((i) => i.alias!.toLowerCase()));
    out += ` ORDER BY ${ordem(cl.order, c, nomes, distinto || uniao)}`;
  }
  if (limitar) {
    if (!cl.order) out += uniao ? " ORDER BY 1" : " ORDER BY (SELECT NULL)";
    out += ` OFFSET ${cl.offset ? valor(cl.offset, c) : "0"} ROWS`;
    if (cl.limit) out += ` FETCH NEXT ${valor(cl.limit, c)} ROWS ONLY`;
  }
  c.est.tipo = itens[0].tipo;
  c.est.lista = itens[0].lista;
  return out;
}

/** select distinct on (a) … order by a, b -> a primeira linha de cada a. */
function distintoEm(ns: No[], cl: Record<string, No[]>, c: Ctx): string {
  if (cl.group || cl.limit || cl.offset || cl.for || cl.select[2]?.t !== "par" || !cl.order) throw new ErroTraducao("distinct on");
  const chaves = porVirgula(cl.select[2].f!);
  const ord = porVirgula(cl.order);
  if (!chaves.every((k, i) => texto(k) === texto(ord[i] ?? []))) throw new ErroTraducao("distinct on com outra ordem");
  const cd = { ...c, dentro: true };
  const de = origem(cl.from ?? erro("distinct on"), cd);
  const itens = porVirgula(cl.select.slice(3)).map((x) => itemSelect(x, cd));
  const nomes = itens.map((it, i) => (it.alias ?? it.implicito ?? (it.ns.length === 1 && it.ns[0].t === "id" ? ultimaParte(it.ns[0].v) : `c${i}`)).toLowerCase());
  const resto = ord.slice(chaves.length);
  const dentro = `SELECT ${itens.map((it, i) => `${it.expr} AS ${parte(nomes[i])}`).join(", ")}, ROW_NUMBER() OVER (PARTITION BY ${chaves.map((k) => valor(k, cd)).join(", ")} ORDER BY `
    + `${resto.length ? resto.map((x) => ordem(x, cd, new Set())).join(", ") : "(SELECT NULL)"}) AS [__n]${` FROM ${de}`}${cl.where ? ` WHERE ${condicao(cl.where, cd)}` : ""}`;
  c.est.tipo = itens[0].tipo;
  c.est.lista = false;
  return `SELECT ${nomes.map(parte).join(", ")} FROM (${dentro}) AS [__d] WHERE [__n] = 1`;
}

const JUNCOES = new Set(["join", "left", "right", "inner", "full", "cross", "outer"]);

function origem(ns: No[], c: Ctx, trancar?: Set<string> | "todas"): string {
  const out: string[] = [];
  let i = 0;
  while (i < ns.length) {
    const n = ns[i];
    const p = pal(n);
    if (eOp(n, ",")) {
      out.push(",");
      i++;
      continue;
    }
    if (JUNCOES.has(p)) {
      // left join lateral (…) x on true -> OUTER APPLY · cross join lateral (…) x -> CROSS APPLY
      const j = ns.findIndex((x, k) => k >= i && pal(x) === "join");
      if (pal(ns[j + 1]) === "lateral") {
        out.push(p === "left" ? "OUTER APPLY" : "CROSS APPLY");
        i = j + 2;
        const [t, k] = tabela(ns, i, c, trancar);
        out.push(t);
        i = k;
        if (pal(ns[i]) === "on") {
          if (pal(ns[i + 1]) !== "true") throw new ErroTraducao("lateral com condição");
          i += 2;
        }
        continue;
      }
      out.push(ns.slice(i, j + 1).map((x) => x.v.toUpperCase()).join(" "));
      i = j + 1;
      continue;
    }
    if (p === "on") {
      let k = i + 1;
      while (k < ns.length && !JUNCOES.has(pal(ns[k])) && !eOp(ns[k], ",")) k++;
      out.push(`ON ${condicao(ns.slice(i + 1, k), c)}`);
      i = k;
      continue;
    }
    const [t, k] = tabela(ns, i, c, trancar);
    if (k === i) throw new ErroTraducao(`from «${texto(ns)}»`);
    out.push(t);
    i = k;
  }
  return out.join(" ").replace(/ ,/g, ",");
}

/** Uma tabela, subconsulta ou lista de valores, com o seu nome. Devolve o texto e a posição seguinte. */
function tabela(ns: No[], i0: number, c: Ctx, trancar?: Set<string> | "todas"): [string, number] {
  let i = i0;
  const n = ns[i++];
  let s: string;
  let base = "";
  if (n.t === "par") {
    if (pal(n.f![0]) === "values") s = `(${valores(n.f!, c)})`;
    else if (eConsulta(n.f!)) s = `(${consulta(n.f!, { ...c, dentro: true })})`;
    else s = `(${origem(n.f!, c, trancar)})`;
  } else if (n.t === "id" && ns[i]?.t === "par" && pal(n) === "__linhas") {
    // Muitas linhas num só parâmetro JSON (ver src/lib/bd/sqlserver.ts)
    const [p, ...cols] = porVirgula(ns[i++].f!);
    const cs = cols.map((x) => x[0].v.slice(1, -1));
    return [`OPENJSON(${valor(p, c)}) WITH (${cs.map((x) => `[${x}] nvarchar(max) '$."${x}"'`).join(", ")})`, i];
  } else if (pal(n) === "unnest" && ns[i]?.t === "par") {
    // Listas paralelas -> linhas. unnest(a::text[], b::text[]) n(x, y)
    const ls = porVirgula(ns[i++].f!).map((x) => {
      if (texto(x.slice(1)) !== ":: text [ ]") throw new ErroTraducao("unnest: só com listas ::text[]");
      return `OPENJSON(${valor(x.slice(0, 1), c)})`;
    });
    if (pal(ns[i]) === "as") i++;
    const al = ns[i]?.t === "id" ? ns[i++].v : erro("unnest sem nome");
    const cols = ns[i]?.t === "par" ? parenteses(ns[i++]) : `(${nome(al)})`;
    return [`(SELECT ${ls.map((_, k) => `[l${k}].[value]`).join(", ")} FROM ${ls.map((x, k) => `${k ? "JOIN " : ""}${x} AS [l${k}]${k ? ` ON [l${k}].[key] = [l0].[key]` : ""}`).join(" ")}) AS ${nome(al)}${cols}`, i];
  } else if (n.t === "id" && ns[i]?.t !== "par") {
    base = pal(n);
    s = nome(n.v);
  } else throw new ErroTraducao(`from «${texto(ns.slice(i0, i0 + 2))}»`);

  let alias = "";
  if (pal(ns[i]) === "as") i++;
  if (ns[i]?.t === "id" && !JUNCOES.has(pal(ns[i])) && !["on", "set", "using", "where"].includes(pal(ns[i]))) {
    alias = pal(ns[i]);
    s += ` AS ${nome(ns[i++].v)}`;
    if (ns[i]?.t === "par") s += ` ${parenteses(ns[i++])}`;
  }
  if (base && trancar && (trancar === "todas" || trancar.has(alias || base))) s += " WITH (UPDLOCK, ROWLOCK)";
  return [s, i];
}

const valores = (ns: No[], c: Ctx) =>
  `VALUES ${porVirgula(ns.slice(1)).map((l) => (l.length === 1 && l[0].t === "par" ? `(${porVirgula(l[0].f!).map((x) => (pal(x[0]) === "default" ? "DEFAULT" : valor(x, c))).join(", ")})` : erro("values"))).join(", ")}`;

// ---------- Alterações ----------

function separar(ns: No[], ...palavras: string[]): Record<string, No[]> {
  const out: Record<string, No[]> = { "": [] };
  let atual = "";
  for (let i = 0; i < ns.length; i++) {
    const p = pal(ns[i]);
    if (palavras.includes(p) && !(p === "from" && pal(ns[i - 1]) === "distinct") && !(p in out)) out[(atual = p)] = [];
    else out[atual].push(ns[i]);
  }
  return out;
}

function saida(ret: No[] | undefined, nomes: string[], pseudo: "inserted" | "deleted", c: Ctx): string {
  if (!ret) return "";
  const cr: Ctx = { ...c, retorno: { nomes: new Set(nomes.map((x) => x.toLowerCase())), pseudo } };
  return ` OUTPUT ${porVirgula(ret).map((x) => {
    const i = itemSelect(x, cr);
    return escrever(i);
  }).join(", ")}`;
}

function atribuicoes(ns: No[], c: Ctx, tab: string): string {
  const cols = new Set<string>();
  const out = porVirgula(juntarCase(ns)).map((x) => {
    if (x[0].t !== "id" || !eOp(x[1], "=")) throw new ErroTraducao(`set «${texto(x)}»`);
    cols.add(ultimaParte(x[0].v));
    return `${parte(ultimaParte(x[0].v))} = ${pal(x[2]) === "default" && x.length === 3 ? "DEFAULT" : valor(x.slice(2), c)}`;
  });
  // No Postgres é um trigger (set_updated_at)
  const at = META.atualizado[tab];
  if (at && !cols.has(at)) out.push(`[${at}] = SYSUTCDATETIME()`);
  return out.join(", ");
}

const semEsquema = (v: string) => v.toLowerCase().replace(/^public\./, "").replace(/"/g, "");

function inserir(ns: No[], c: Ctx): string {
  if (pal(ns[1]) !== "into" || ns[2]?.t !== "id") throw new ErroTraducao("insert");
  const tab = semEsquema(ns[2].v);
  let i = 3;
  let alias = "";
  if (pal(ns[i]) === "as") {
    alias = pal(ns[i + 1]);
    i += 2;
  }
  const temCols = ns[i]?.t === "par";
  const cols = temCols ? porVirgula(ns[i++].f!).map((x) => ultimaParte(x[0].v)) : [];
  const resto = ns.slice(i);
  const ir = resto.findIndex((n) => pal(n) === "returning");
  const ret = ir < 0 ? undefined : resto.slice(ir + 1);
  const corpo = ir < 0 ? resto : resto.slice(0, ir);
  const ic = corpo.findIndex((n, k) => pal(n) === "on" && pal(corpo[k + 1]) === "conflict");
  const fonteNs = ic < 0 ? corpo : corpo.slice(0, ic);
  const lista = `(${cols.map(parte).join(", ")})`;

  if (ic < 0) {
    const out = saida(ret, [tab, alias], "inserted", c);
    if (pal(fonteNs[0]) === "default") return `INSERT INTO ${nome(tab)}${out} DEFAULT VALUES`;
    const fonte = pal(fonteNs[0]) === "values" ? valores(fonteNs, c) : consulta(fonteNs, { ...c, semMarca: true });
    return `INSERT INTO ${nome(tab)} ${temCols ? lista : ""}${out} ${fonte}`;
  }

  // insert … on conflict -> MERGE (HOLDLOCK: dois pedidos ao mesmo tempo não criam a linha duas vezes)
  if (!temCols) throw new ErroTraducao("on conflict sem lista de colunas");
  const fonte = pal(fonteNs[0]) === "values" ? valores(fonteNs, c) : consulta(fonteNs, { ...c, dentro: true });
  let r = corpo.slice(ic + 2);
  const alvo = alias || tab;
  let chaves: string[][] = [];
  let on = "";
  if (r[0]?.t === "par") {
    // Uma chave pode ser uma expressão, ex.: lower(btrim(nome))
    const com = (x: No[], t: string): No[] => x.map((n, k) => (n.t === "par" ? { ...n, f: com(n.f!, t) } : n.t === "id" && x[k + 1]?.t !== "par" ? { ...n, v: `${t}.${n.v}` } : n));
    on = porVirgula(r[0].f!).map((x) => `${valor(com(x, alvo), c)} = ${valor(com(x, "excluded"), c)}`).join(" AND ");
    r = r.slice(1);
    if (pal(r[0]) === "where") throw new ErroTraducao("on conflict … where");
  } else {
    chaves = (META.unicos[tab] ?? []).filter((k) => k.every((x) => cols.includes(x)));
    if (!chaves.length) throw new ErroTraducao(`on conflict sem chave conhecida em ${tab}`);
  }
  if (pal(r[0]) !== "do") throw new ErroTraducao("on conflict");
  on ||= chaves.map((k) => k.map((x) => `[${alvo}].[${x}] = [excluded].[${x}]`).join(" AND ")).map((x) => (chaves.length > 1 ? `(${x})` : x)).join(" OR ");
  let quando = "";
  if (pal(r[1]) === "update") {
    const s = separar(r.slice(3), "where");
    quando = ` WHEN MATCHED${s.where ? ` AND (${condicao(s.where, c)})` : ""} THEN UPDATE SET ${atribuicoes(s[""], c, tab)}`;
  } else if (pal(r[1]) !== "nothing") throw new ErroTraducao("on conflict do");
  return `MERGE INTO ${nome(tab)} WITH (HOLDLOCK) AS ${parte(alvo)} USING (${fonte}) AS [excluded] ${lista} ON ${on}${quando}`
    + ` WHEN NOT MATCHED BY TARGET THEN INSERT ${lista} VALUES (${cols.map((x) => `[excluded].${parte(x)}`).join(", ")})${saida(ret, [tab, alias], "inserted", c)};`;
}

function alterar(ns: No[], c: Ctx): string {
  const is = ns.findIndex((n) => pal(n) === "set");
  if (ns[1]?.t !== "id" || is < 2) throw new ErroTraducao("update");
  const tab = semEsquema(ns[1].v);
  const alias = is > 2 ? pal(ns[is - 1]) : "";
  const s = separar(juntarCase(ns.slice(is + 1)), "from", "where", "returning");
  let out = `UPDATE ${nome(alias || tab)} SET ${atribuicoes(s[""], c, tab)}${saida(s.returning, [tab, alias], "inserted", c)}`;
  if (alias || s.from) out += ` FROM ${nome(tab)}${alias ? ` AS ${nome(alias)}` : ""}${s.from ? `, ${origem(s.from, c)}` : ""}`;
  if (s.where) out += ` WHERE ${condicao(s.where, c)}`;
  return out;
}

/**
 * O SQL Server não aceita todas as cascatas do Postgres (dois caminhos até à mesma tabela). As que faltam
 * fazem-se aqui, das tabelas mais fundas para a de cima. "linhas" é a consulta com os ids que vão ser apagados.
 */
function antesDeApagar(tab: string, linhas: string, visto: string[] = []): string[] {
  if (visto.includes(tab)) throw new ErroTraducao(`apagar em ciclo: ${[...visto, tab].join(" > ")}`);
  return (META.dependentes[tab] ?? []).flatMap(([filha, col, acao, falta]) => {
    const onde = `[${col}] IN (${linhas})`;
    if (acao === "n") return falta ? [`UPDATE [${filha}] SET [${col}] = NULL WHERE ${onde}`] : [];
    const netas = META.dependentes[filha] ? antesDeApagar(filha, `SELECT [id] FROM [${filha}] WHERE ${onde}`, [...visto, tab]) : [];
    return falta ? [...netas, `DELETE FROM [${filha}] WHERE ${onde}`] : netas;
  });
}

function apagar(ns: No[], c: Ctx): string {
  if (pal(ns[1]) !== "from" || ns[2]?.t !== "id") throw new ErroTraducao("delete");
  const tab = semEsquema(ns[2].v);
  const s = separar(ns.slice(3), "using", "where", "returning");
  const alias = s[""].length ? pal(s[""][s[""].length - 1]) : "";
  let out = `DELETE FROM ${nome(alias || tab)}${saida(s.returning, [tab, alias], "deleted", c)}`;
  if (alias || s.using) out += ` FROM ${nome(tab)}${alias ? ` AS ${nome(alias)}` : ""}${s.using ? `, ${origem(s.using, c)}` : ""}`;
  if (s.where) out += ` WHERE ${condicao(s.where, c)}`;
  const antes = META.dependentes[tab] ? antesDeApagar(tab, `SELECT [id] FROM ${nome(tab)}${alias ? ` AS ${nome(alias)}` : ""}${s.where ? ` WHERE ${condicao(s.where, c)}` : ""}`) : [];
  if (!antes.length) return out;
  if (s.using) throw new ErroTraducao(`delete … using em ${tab}, que tem dependentes`);
  return `SET XACT_ABORT ON; BEGIN TRANSACTION; ${[...antes, out].join("; ")}; COMMIT;`;
}

const feitas = new Map<string, string>();

/** Traduz uma consulta (com marcas $1, $2…). O resultado fica em memória: cada texto só é traduzido uma vez. */
export function traduzir(sql: string): string {
  const ja = feitas.get(sql);
  if (ja !== undefined) return ja;
  const ns = ler(sql).filter((n) => !eOp(n, ";"));
  // Fila por nome até ao fim da transação
  const fila = texto(ns).match(/^select pg_advisory_xact_lock \(hashtext \(\$(\d+)\)\)$/);
  const r = fila ? `DECLARE @r int; EXEC @r = sp_getapplock @Resource = @p${fila[1]}, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 15000; `
    + "IF @r < 0 THROW 50001, 'Outro pedido igual ainda está a decorrer. Tente de novo.', 1;" : consulta(ns, { dentro: false, est: { json: new Set() } });
  if (feitas.size > 2000) feitas.clear();
  feitas.set(sql, r);
  return r;
}
