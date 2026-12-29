#!/usr/bin/env bash
# SQL Server de testes (container local) com uma base de dados por suite, copiada da h2p360_teste do Postgres.
# Uso: testes/preparar-sqlserver.sh nome_bd...     (corre-se por testes/correr.sh com MOTOR=sqlserver)
set -euo pipefail
cd "$(dirname "$0")/.."
C=h2p360-mssql-e2e SA=Teste_Local_123 APP=App_Teste_9876x PORTA=${MSSQL_PORTA:-14331}
if ! docker exec $C true 2>/dev/null; then
  docker rm -f $C >/dev/null 2>&1 || true
  docker run -d --name $C -p "$PORTA:1433" -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD=$SA mcr.microsoft.com/mssql/server:2022-latest >/dev/null
fi
S="docker exec -i $C /opt/mssql-tools18/bin/sqlcmd -S localhost -C -b -I -W -h -1"
for _ in $(seq 60); do $S -U sa -P $SA -Q "SELECT 1" >/dev/null 2>&1 && break; sleep 2; done
T=$(mktemp -d); trap 'rm -r "$T"' EXIT
npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script 2>/dev/null >"$T/ddl.sql"
uma() {
  local bd=$1
  $S -U sa -P $SA -Q "IF DB_ID('$bd') IS NOT NULL BEGIN ALTER DATABASE [$bd] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$bd]; END" >/dev/null
  $S -U sa -P $SA -v BD="$bd" SENHA="$APP" -i /dev/stdin <scripts/sqlserver/00-criar-bd-dev.sql >/dev/null
  for f in "$T/ddl.sql" prisma/sqlserver-indices.sql prisma/sqlserver-extra.sql; do $S -U h2p360_app -P $APP -d "$bd" -i /dev/stdin <"$f" >/dev/null; done
  ORIGEM="postgres://h2p360_app:teste_local@localhost:$PGPORT/h2p360_teste" \
  DESTINO="sqlserver://localhost:$PORTA;database=$bd;user=h2p360_app;password={$APP};encrypt=true;trustServerCertificate=true" node scripts/sqlserver/copiar-dados.mjs | tail -1
}
export -f uma; export C SA APP PORTA S T
printf '%s\n' "$@" | xargs -P 3 -I{} bash -euo pipefail -c 'uma {}'
