// Ligação para scripts simples, à base de dados do DATABASE_URL (postgres:// ou sqlserver://).
// Aqui não há tradução: só servem consultas que as duas bases de dados percebem.
export function lerLigacao(url) {
  const d = url.match(/^sqlserver:\/\/([^;:]+)(?::(\d+))?(.*)$/);
  if (!d) throw new Error("Ligação inválida: use sqlserver://servidor:porta;database=…;user=…;password={…}");
  const p = {};
  for (const x of d[3].matchAll(/;\s*([^=;]+)=(?:\{((?:[^}]|\}\})*)\}|([^;]*))/g)) p[x[1].toLowerCase()] = x[2]?.replace(/\}\}/g, "}") ?? x[3];
  return {
    server: d[1], port: Number(d[2] ?? 1433), database: p.database, user: p.user, password: p.password, requestTimeout: 120_000,
    options: { encrypt: p.encrypt !== "false", trustServerCertificate: p.trustservercertificate === "true", useUTC: true },
  };
}

export async function ligar(url) {
  if (!url.startsWith("sqlserver://")) {
    const { default: postgres } = await import("postgres");
    return postgres(url, { prepare: false, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : "require", max: 1 });
  }
  const { default: mssql } = await import("mssql");
  const pool = await new mssql.ConnectionPool(lerLigacao(url)).connect();
  const sql = async (partes, ...valores) => {
    const r = pool.request();
    valores.forEach((v, i) => (v instanceof Date ? r.input(`p${i}`, mssql.DateTime2, v) : r.input(`p${i}`, v)));
    return (await r.query(partes.reduce((t, x, i) => `${t}@p${i - 1}${x}`))).recordset ?? [];
  };
  return Object.assign(sql, { end: () => pool.close() });
}
