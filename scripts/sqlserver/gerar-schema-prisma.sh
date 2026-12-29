#!/usr/bin/env bash
# Volta a gerar prisma/schema.prisma (SQL Server) a partir de supabase/migrations.
# Correr sempre que entrar uma migração nova. Precisa de um Postgres local (como os testes).
# Uso: PGHOST=... PGPORT=... PGUSER=postgres scripts/sqlserver/gerar-schema-prisma.sh
set -euo pipefail
DIR=$(cd "$(dirname "$0")/../.." && pwd)
TMP=$(mktemp -d)
BD=h2p360_schema_pull
"$DIR/scripts/bd-teste-local.sh" "$BD" x >/dev/null
cat > "$TMP/schema.prisma" <<'P'
generator client {
  provider = "prisma-client"
  output   = "x"
}
datasource db {
  provider = "postgresql"
}
P
cat > "$TMP/prisma.config.ts" <<P
export default { schema: "schema.prisma", datasource: { url: "postgresql://${PGUSER:-postgres}@localhost:${PGPORT:-5432}/$BD?host=${PGHOST:-localhost}" } };
P
ln -s "$DIR/node_modules" "$TMP/node_modules"
(cd "$TMP" && npx prisma db pull >/dev/null)
cd "$DIR"
{
  echo "-- GERADO por scripts/sqlserver/gerar-schema-prisma.sh. Não editar à mão."
  echo "-- Índices únicos filtrados: no SQL Server um UNIQUE normal só aceita um NULL."
  echo "SET QUOTED_IDENTIFIER ON; SET ANSI_NULLS ON;"
  # O que o Postgres faz sozinho ao apagar uma linha (c = apaga as dependentes, n = põe a vazio)
  APAGAR=$(psql -d "$BD" -Atc "select conrelid::regclass::text || ' ' || a.attname::text || ' ' || confrelid::regclass::text || ' ' || confdeltype::text
    from pg_constraint join pg_attribute a on a.attrelid = conrelid and a.attnum = conkey[1]
    where contype = 'f' and connamespace = 'public'::regnamespace and confdeltype in ('c', 'n') and cardinality(conkey) = 1 order by 1") \
  node scripts/sqlserver/gerar-schema-prisma.mjs "$TMP/schema.prisma" prisma/schema.prisma
} > prisma/sqlserver-indices.sql
npx prisma format >/dev/null
npx prisma validate
psql -q -d postgres -c "drop database if exists $BD"
rm -rf "$TMP"
echo "prisma/schema.prisma e prisma/sqlserver-indices.sql atualizados."
