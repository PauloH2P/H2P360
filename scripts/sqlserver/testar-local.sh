#!/usr/bin/env bash
# Testa o esquema SQL Server num container local (SQL Server 2022 Developer):
# fase 0 (BD + login da app), esquema Prisma, índices filtrados, vista e triggers, e algumas regras.
# Uso: scripts/sqlserver/testar-local.sh   (precisa de Docker)
set -euo pipefail
DIR=$(cd "$(dirname "$0")/../.." && pwd)
SA=Teste_Local_123; APP='App_Teste_9876!x'
docker rm -f h2p360-mssql >/dev/null 2>&1 || true
docker run -d --name h2p360-mssql -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD=$SA mcr.microsoft.com/mssql/server:2022-latest >/dev/null
until docker exec h2p360-mssql /opt/mssql-tools18/bin/sqlcmd -S localhost -C -U sa -P $SA -Q "SELECT 1" >/dev/null 2>&1; do sleep 2; done
S="docker exec -i h2p360-mssql /opt/mssql-tools18/bin/sqlcmd -S localhost -C -b -I -W -h -1"
A="-U h2p360_app -P $APP -d H2P360_DEV"
(cd "$DIR" && npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script 2>/dev/null) > /tmp/h2p360_ddl.sql
for f in "$DIR/scripts/sqlserver/00-criar-bd-dev.sql" /tmp/h2p360_ddl.sql "$DIR/prisma/sqlserver-indices.sql" "$DIR/prisma/sqlserver-extra.sql"; do
  docker cp "$f" h2p360-mssql:/tmp/x.sql >/dev/null
  if [[ $f == *00-criar* ]]; then $S -U sa -P $SA -i /tmp/x.sql -v BD=H2P360_DEV SENHA="$APP" >/dev/null; else $S $A -i /tmp/x.sql >/dev/null; fi
  echo "ok: $(basename "$f")"
done
$S $A -i /dev/stdin < "$DIR/scripts/sqlserver/testes-regras.sql"
docker rm -f h2p360-mssql >/dev/null
