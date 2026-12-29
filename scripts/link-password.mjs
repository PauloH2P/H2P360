#!/usr/bin/env node
// Gera um link de uso único para um colaborador definir a password (ex.: primeiro administrador num servidor novo).
// Uso: DATABASE_URL=postgres://… (ou sqlserver://…) APP_URL=https://... node scripts/link-password.mjs email@h2p.pt [horas=24]
import { createHash, randomBytes } from "node:crypto";
import { ligar } from "./sqlserver/ligar.mjs";

const [email, horas = "24"] = process.argv.slice(2);
if (!email || !process.env.DATABASE_URL || !process.env.APP_URL) {
  console.error("Uso: DATABASE_URL=... APP_URL=... node scripts/link-password.mjs email [horas]");
  process.exit(1);
}
const sql = await ligar(process.env.DATABASE_URL);
try {
  const [c] = await sql`select c.id, ct.colaborador_id as conta from colaboradores c left join contas ct on ct.colaborador_id = c.id
                         where lower(c.email) = lower(${email}) and c.ativo = ${true}`;
  if (!c) throw new Error("Não há colaborador ativo com esse email.");
  const token = randomBytes(32).toString("base64url");
  await sql`delete from tokens_password where colaborador_id = ${c.id} and usado_em is null`;
  await sql`insert into tokens_password (token_hash, colaborador_id, tipo, expira_em)
            values (${createHash("sha256").update(token).digest("hex")}, ${c.id}, ${c.conta ? "redefinir" : "primeiro"},
                    ${new Date(Date.now() + Number(horas) * 3600_000)})`;
  console.log(`${process.env.APP_URL.replace(/\/$/, "")}/definir-password?t=${token}`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
