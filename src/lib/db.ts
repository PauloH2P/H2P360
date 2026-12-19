import "server-only";
import postgres from "postgres";
import { env } from "@/lib/env";

/**
 * Ligação à base de dados (Postgres standard).
 * Todas as consultas usam o "tagged template" sql`...`: os valores vão sempre como parâmetros
 * ($1, $2…) e nunca são colados no texto do SQL, o que impede injeção de SQL.
 * Para mudar para um servidor próprio basta trocar DATABASE_URL.
 */
declare global {
  var __h2p360_sql: postgres.Sql | undefined;
}

function criar() {
  const e = env();
  const local = /@(localhost|127\.0\.0\.1)[:/]|host=\//.test(e.DATABASE_URL);
  return postgres(e.DATABASE_URL, {
    // Pooler em modo transação (Supabase/PgBouncer) não suporta prepared statements com nome.
    prepare: false,
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: e.DATABASE_SSL === "disable" || (local && e.DATABASE_SSL !== "require") ? false : "require",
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

const instancia = () => (globalThis.__h2p360_sql ??= criar());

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
