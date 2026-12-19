#!/usr/bin/env node
// Gera um link de uso único para um colaborador definir a password (ex.: primeiro administrador num servidor novo).
// Uso: DATABASE_URL=postgres://... APP_URL=https://... node scripts/link-password.mjs email@h2p.pt [horas=24]
import { createHash, randomBytes } from "node:crypto";
import postgres from "postgres";

const [email, horas = "24"] = process.argv.slice(2);
if (!email || !process.env.DATABASE_URL || !process.env.APP_URL) {
  console.error("Uso: DATABASE_URL=... APP_URL=... node scripts/link-password.mjs email [horas]");
  process.exit(1);
}
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL);
const sql = postgres(process.env.DATABASE_URL, { prepare: false, ssl: local ? false : "require", max: 1 });
try {
  const [c] = await sql`select id, (select count(*) from contas where colaborador_id = colaboradores.id) > 0 as tem
                          from colaboradores where lower(email) = lower(${email}) and ativo`;
  if (!c) throw new Error("Não há colaborador ativo com esse email.");
  const token = randomBytes(32).toString("base64url");
  await sql`delete from tokens_password where colaborador_id = ${c.id} and usado_em is null`;
  await sql`insert into tokens_password (token_hash, colaborador_id, tipo, expira_em)
            values (${createHash("sha256").update(token).digest("hex")}, ${c.id}, ${c.tem ? "redefinir" : "primeiro"},
                    now() + make_interval(hours => ${Number(horas)}))`;
  console.log(`${process.env.APP_URL.replace(/\/$/, "")}/definir-password?t=${token}`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
