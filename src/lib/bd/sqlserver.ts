import "server-only";
import type postgres from "postgres";
import type mssql from "mssql";
import esquema from "./esquema.json";
import { Ajuda, Cru, Json, montar, type Partes } from "./montar";
import { MARCA_JSON, traduzir } from "./traduzir";

/**
 * Ligação ao SQL Server com a mesma forma de usar da biblioteca "postgres" (sql`...`, sql.begin, sql(objeto)…).
 * O texto é traduzido por traduzir.ts e os valores vão sempre como parâmetros.
 */

/** sqlserver://servidor:1433;database=…;user=…;password={…};encrypt=true;trustServerCertificate=true (o formato do Prisma). */
export function lerLigacao(url: string): mssql.config {
  const m = url.match(/^sqlserver:\/\/([^;:\\/]+)(?::(\d+))?(;.*)?$/);
  if (!m) throw new Error("DATABASE_URL do SQL Server inválido: use sqlserver://servidor:porta;database=…;user=…;password={…}");
  const p: Record<string, string> = {};
  // Um valor entre chavetas pode ter ; e = (uma } escreve-se }})
  for (const x of (m[3] ?? "").matchAll(/;\s*([^=;]+)=(?:\{((?:[^}]|\}\})*)\}|([^;]*))/g)) {
    p[x[1].trim().toLowerCase()] = x[2] !== undefined ? x[2].replace(/\}\}/g, "}") : x[3];
  }
  const instancia = p.instancename;
  return {
    server: m[1],
    ...(instancia ? {} : { port: Number(m[2] ?? 1433) }),
    database: p.database,
    user: p.user ?? p.username,
    password: p.password,
    connectionTimeout: 10_000,
    // Tal como no Postgres: uma consulta nunca passa de 20 s
    requestTimeout: 20_000,
    pool: { max: 10, min: 0, idleTimeoutMillis: 30_000 },
    options: {
      appName: "h2p360",
      encrypt: p.encrypt !== "false",
      trustServerCertificate: p.trustservercertificate === "true",
      useUTC: true,
      ...(instancia ? { instanceName: instancia } : {}),
    },
  };
}

/** Os códigos de erro do Postgres que a app já conhece (ver src/lib/dados/erros.ts). */
const CODIGOS: Record<number, string> = {
  2627: "23505", 2601: "23505", // duplicado
  547: "23503", // chave estrangeira ou CHECK
  515: "23502", // falta um valor obrigatório
  208: "42P01", 207: "42703", // tabela ou coluna que não existe
  8169: "22P02", 8114: "22P02", 245: "22P02", // valor que não se converte
  241: "22007", 242: "22007", 295: "22007", // data inválida
  8115: "22003", 220: "22003", 2628: "22001", 8152: "22001",
  1205: "40P01", // bloqueio mútuo
};
function comCodigo(e: unknown): unknown {
  const n = (e as { number?: unknown })?.number;
  if (e instanceof Error && typeof n === "number") {
    const codigo = n >= 50000 ? "P0001" : CODIGOS[n];
    if (codigo) Object.assign(e, { code: codigo });
  }
  return e;
}

const COLUNAS_JSON = new Set(esquema.json);

/** Os valores como a app os espera: datas em texto ISO, uuid em minúsculas, bigint em texto, listas e objetos lidos do JSON. */
function lerLinhas(r: mssql.IResult<Record<string, unknown>>, tipos: typeof mssql): Record<string, unknown>[] {
  const linhas = r.recordset ?? [];
  const cols = r.recordset?.columns ?? {};
  const conv: [string, (v: never) => unknown][] = [];
  for (const [nome, c] of Object.entries(cols)) {
    const t = typeof c.type === "function" ? c.type : (c.type as { type?: unknown })?.type;
    if (t === tipos.UniqueIdentifier) conv.push([nome, (v: string) => v.toLowerCase()]);
    else if (t === tipos.Date) conv.push([nome, (v: Date) => v.toISOString().slice(0, 10)]);
    else if (t === tipos.DateTime2 || t === tipos.DateTime || t === tipos.SmallDateTime) conv.push([nome, (v: Date) => v.toISOString()]);
    else if (nome.startsWith(MARCA_JSON) || COLUNAS_JSON.has(nome)) conv.push([nome, (v: unknown) => (typeof v === "string" && /^\s*[[{"]/.test(v) ? JSON.parse(v) : v)]);
  }
  const marcadas = Object.keys(cols).filter((n) => n.startsWith(MARCA_JSON));
  return linhas.map((l) => {
    const o: Record<string, unknown> = { ...l };
    for (const [nome, f] of conv) if (o[nome] !== null) o[nome] = f(o[nome] as never);
    for (const nome of marcadas) {
      o[nome.slice(MARCA_JSON.length)] = o[nome];
      delete o[nome];
    }
    return o;
  });
}

type Correr = (texto: string, valores: unknown[]) => Promise<unknown>;

/** Só vai à base de dados quando alguém espera por ela (await), para se poder usar também dentro de outra consulta. */
class Consulta implements Partes, PromiseLike<unknown> {
  private feita?: Promise<unknown>;
  constructor(readonly partes: readonly string[], readonly valores: readonly unknown[], private readonly correr: Correr) {}
  private iniciar() {
    return (this.feita ??= (async () => {
      const { texto, valores } = montar(this);
      return this.correr(texto, valores);
    })());
  }
  then<A = unknown, B = never>(ok?: ((v: unknown) => A | PromiseLike<A>) | null, falha?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.iniciar().then(ok, falha);
  }
  catch<B = never>(falha?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.iniciar().catch(falha);
  }
  finally(f?: (() => void) | null) {
    return this.iniciar().finally(f);
  }
}

function criarSql(correr: Correr, extra: object) {
  const f = (primeiro: unknown, ...resto: unknown[]) =>
    Array.isArray(primeiro) && "raw" in primeiro
      ? new Consulta(primeiro as unknown as string[], resto, correr)
      : new Ajuda(primeiro, resto.flat() as string[]);
  return Object.assign(f, { json: (v: unknown) => new Json(v), unsafe: (t: string) => new Cru(t) }, extra) as unknown as postgres.Sql;
}

export function criarSqlServer(url: string): postgres.Sql {
  let ligacao: Promise<{ m: typeof mssql; pool: mssql.ConnectionPool }> | undefined;
  const ligar = () =>
    (ligacao ??= (async () => {
      const m = (await import("mssql")).default;
      const pool = new m.ConnectionPool(lerLigacao(url));
      pool.on("error", (e) => console.error("[bd] ligação ao SQL Server", (e as Error).message));
      await pool.connect();
      return { m, pool };
    })().catch((e) => {
      ligacao = undefined; // volta a tentar no próximo pedido
      throw e;
    }));

  const executar = async (m: typeof mssql, dono: mssql.ConnectionPool | mssql.Transaction, texto: string, valores: unknown[]) => {
    const r = new m.Request(dono as mssql.ConnectionPool);
    valores.forEach((v, i) => {
      const n = `p${i + 1}`;
      if (typeof v === "string") r.input(n, m.NVarChar(v.length > 4000 ? m.MAX : 4000), v);
      else if (typeof v === "boolean") r.input(n, m.Bit, v);
      else if (typeof v === "number") r.input(n, Number.isInteger(v) ? (Math.abs(v) < 2 ** 31 ? m.Int : m.BigInt) : m.Float, v);
      else if (v instanceof Date) r.input(n, m.DateTime2, v);
      else r.input(n, m.NVarChar, v);
    });
    try {
      const res = await r.query<Record<string, unknown>>(traduzir(texto));
      const linhas = lerLinhas(res, m);
      return Object.assign(linhas, { count: res.rowsAffected.at(-1) ?? linhas.length });
    } catch (e) {
      throw comCodigo(e);
    }
  };

  const begin = async (fn: (tx: postgres.Sql) => unknown) => {
    const { m, pool } = await ligar();
    const t = new m.Transaction(pool);
    await t.begin(m.ISOLATION_LEVEL.READ_COMMITTED);
    // Uma transação só corre uma consulta de cada vez: as pedidas em paralelo esperam pela vez
    let fila: Promise<unknown> = Promise.resolve();
    const correr: Correr = (texto, valores) => {
      const r = fila.then(() => executar(m, t, texto, valores));
      fila = r.catch(() => {});
      return r;
    };
    try {
      const r = await fn(criarSql(correr, {}));
      const v = Array.isArray(r) ? await Promise.all(r) : r;
      await fila;
      await t.commit();
      return v;
    } catch (e) {
      await fila;
      await t.rollback().catch(() => {}); // certos erros já anulam a transação no servidor
      throw e;
    }
  };

  return criarSql(
    async (texto, valores) => {
      const { m, pool } = await ligar();
      return executar(m, pool, texto, valores);
    },
    {
      begin,
      end: async () => {
        const l = ligacao;
        ligacao = undefined;
        if (l) await (await l).pool.close();
      },
    },
  );
}
