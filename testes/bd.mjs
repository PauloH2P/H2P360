// A base de dados dos testes, vista pelos próprios testes: Postgres ou SQL Server, conforme o DATABASE_URL da app a testar.
import postgres from "postgres";
import { rolldown } from "rolldown";

export const urlBD = process.env.DATABASE_URL ?? `postgres://h2p360_app:teste_local@localhost:${process.env.PGPORT ?? 5433}/${process.env.BD ?? "h2p360_teste"}`;
export const emSqlServer = urlBD.startsWith("sqlserver://");

export async function abrirBD() {
  if (!emSqlServer) {
    return postgres({ host: process.env.PGHOST ?? "/tmp/pg", port: Number(process.env.PGPORT ?? 5433), user: "postgres", database: process.env.BD ?? "h2p360_teste" });
  }
  // O mesmo código que a app usa, para os testes também poderem escrever as consultas em SQL do Postgres
  const pacote = await rolldown({
    input: "src/lib/bd/sqlserver.ts", external: ["mssql"], platform: "node",
    plugins: [{ name: "server-only", resolveId: (i) => (i === "server-only" ? "\0vazio" : null), load: (i) => (i === "\0vazio" ? "" : null) }],
  });
  const ficheiro = `node_modules/.cache/h2p360-bd-${process.pid}.mjs`;
  await pacote.write({ file: ficheiro, format: "esm", codeSplitting: false });
  const { criarSqlServer } = await import(new URL(`../${ficheiro}`, import.meta.url));
  return criarSqlServer(urlBD);
}
