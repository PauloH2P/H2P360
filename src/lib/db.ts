import "server-only";
import postgres from "postgres";
import { env } from "@/lib/env";
import { criarSqlServer } from "@/lib/bd/sqlserver";

/**
 * Ligação à base de dados: Postgres ou SQL Server, conforme o DATABASE_URL (postgres:// ou sqlserver://).
 * Todas as consultas usam o "tagged template" sql`...`: os valores vão sempre como parâmetros
 * ($1, $2…) e nunca são colados no texto do SQL, o que impede injeção de SQL.
 * As consultas escrevem-se em SQL do Postgres; no SQL Server são traduzidas (src/lib/bd/traduzir.ts).
 * As poucas que o tradutor não conhece escrevem-se nas duas formas, com porMotor().
 */
declare global {
  var __h2p360_sql: postgres.Sql | undefined;
  var __h2p360_sql_uso: number | undefined;
}

/**
 * No Vercel a função é congelada entre pedidos. Enquanto está congelada, o Supavisor (ou a rede)
 * pode fechar as ligações paradas, mas o cliente não dá por isso: ao acordar, reutiliza um socket
 * morto e a consulta fica pendurada até o Vercel cortar o pedido aos 300 s.
 * Por isso, se a instância esteve parada mais do que PARADA_MAX_MS, as ligações antigas são
 * descartadas e abre-se um cliente novo (custa uma ligação nova, poucas dezenas de ms).
 */
const PARADA_MAX_MS = 5_000;

export type Motor = "postgres" | "sqlserver";
export const motor = (): Motor => (env().DATABASE_URL.startsWith("sqlserver://") ? "sqlserver" : "postgres");
/** Escolhe a forma certa para a base de dados em uso (consultas ou pedaços de consulta). */
export const porMotor = <T>(x: Record<Motor, () => T>): T => x[motor()]();

function criar(): postgres.Sql {
  const e = env();
  if (motor() === "sqlserver") return criarSqlServer(e.DATABASE_URL);
  const local = /@(localhost|127\.0\.0\.1)[:/]|host=\//.test(e.DATABASE_URL);
  return postgres(e.DATABASE_URL, {
    // Pooler em modo transação (Supabase/PgBouncer) não suporta prepared statements com nome.
    prepare: false,
    max: 5,
    // Sem pipelining: o Supavisor (porta 6543, modo transação) antes da 2.10 fica pendurado quando
    // recebe várias consultas seguidas na mesma ligação (ficam em ClientRead e a resposta nunca chega).
    // Era isto que travava as páginas com várias consultas em paralelo, como o Novo documento.
    max_pipeline: 1,
    // Rede de segurança do lado da app: uma consulta (espera + execução) nunca passa de 20 s.
    // Se o servidor não responder, a consulta falha com QUERY_TIMEOUT e o pool volta a ligar.
    query_timeout: 20,
    // Ligações paradas fecham depressa e nenhuma vive mais de 5 min (evita sockets mortos).
    idle_timeout: 5,
    max_lifetime: 300,
    connect_timeout: 10,
    keep_alive: 10,
    ssl: e.DATABASE_SSL === "disable" || (local && e.DATABASE_SSL !== "require") ? false : "require",
    // Os limites de tempo das consultas estão no papel h2p360_app (migração 0019): o
    // Supavisor em modo transação pode não passar parâmetros de arranque à base de dados.
    connection: { application_name: "h2p360" },
    onnotice: () => {},
    // Datas como texto ISO (como a app já espera), numéricos como número.
    types: {
      data: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
      instante: { to: 1184, from: [1184, 1114], serialize: (x: string | Date) => (x instanceof Date ? x.toISOString() : x), parse: (x: string) => new Date(x).toISOString() },
      numerico: { to: 1700, from: [1700], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    },
  });
}

function instancia() {
  const agora = Date.now();
  const anterior = globalThis.__h2p360_sql;
  if (anterior && motor() === "postgres" && agora - (globalThis.__h2p360_sql_uso ?? agora) > PARADA_MAX_MS) {
    // Dá até 30 s a consultas que ainda estejam a correr e fecha o resto.
    anterior.end({ timeout: 30 }).catch(() => {});
    globalThis.__h2p360_sql = undefined;
  }
  globalThis.__h2p360_sql_uso = agora;
  return (globalThis.__h2p360_sql ??= criar());
}

/** Criada só no primeiro uso (o build não precisa de base de dados). */
export const sql: postgres.Sql = new Proxy(function () {} as unknown as postgres.Sql, {
  get(_, prop) {
    const i = instancia();
    const v = Reflect.get(i, prop);
    return typeof v === "function" ? v.bind(i) : v;
  },
  apply(_, __, args) {
    return (instancia() as unknown as (...a: unknown[]) => unknown)(...args);
  },
}) as postgres.Sql;
