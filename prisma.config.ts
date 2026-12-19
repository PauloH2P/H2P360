import { defineConfig } from "prisma/config";

// DATABASE_URL_SQLSERVER fica em .env.local (criado pelo scripts/sqlserver/fase0.ps1).
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL_SQLSERVER ?? "sqlserver://localhost:1433;database=H2P360_DEV" },
});
