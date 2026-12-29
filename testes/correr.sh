#!/usr/bin/env bash
# Corre as suites e2e em paralelo (4 de cada vez), cada uma com a sua base de dados e porta.
# Precisa de `npm run build` feito e do Postgres local (PGHOST/PGPORT/PGUSER). "a+b" corre b a seguir a a, na mesma base de dados.
# Com MOTOR=sqlserver a app corre contra um SQL Server de testes em container (por agora só a suite seguranca está convertida).
# Uso: testes/correr.sh [suite...]   ex.: testes/correr.sh fluxo compras+novo-documento
set -uo pipefail
cd "$(dirname "$0")/.."
SUITES=("$@"); [ ${#SUITES[@]} -eq 0 ] && SUITES=(seguranca compras+novo-documento fluxo pessoas tabelas nif sharepoint documentos financeiro qas)
export LOGS=${LOGS:-/tmp/h2p360-testes} PGPORT=${PGPORT:-5433}
mkdir -p "$LOGS"
testes/preparar.sh >"$LOGS/preparar.log" 2>&1 || { cat "$LOGS/preparar.log"; exit 1; }
nome_bd() { echo "h2p360_t_$(echo "$1" | tr '+-' '__')"; }
for s in "${SUITES[@]}"; do
  psql -q -d postgres -c "drop database if exists $(nome_bd "$s")" -c "create database $(nome_bd "$s") template h2p360_teste" 2>/dev/null || exit 1
done
if [ "${MOTOR:-postgres}" = sqlserver ]; then
  nomes=(); for s in "${SUITES[@]}"; do nomes+=("$(nome_bd "$s")"); done
  testes/preparar-sqlserver.sh "${nomes[@]}" >"$LOGS/preparar-sqlserver.log" 2>&1 || { cat "$LOGS/preparar-sqlserver.log"; exit 1; }
fi
node testes/mock-claude.mjs >/dev/null 2>&1 & mock=$!
node testes/mock-graph.mjs >/dev/null 2>&1 & graph=$!
node testes/mock-toconline.mjs >/dev/null 2>&1 & toc=$!
trap 'kill $mock $graph $toc 2>/dev/null' EXIT

uma() {
  local s=$1 p=$2 bd=$3 r=0 n
  export DATABASE_URL="postgres://h2p360_app:teste_local@localhost:$PGPORT/$bd" APP_URL="http://localhost:$p" PORT=$p
  [ "${MOTOR:-postgres}" = sqlserver ] && DATABASE_URL="sqlserver://localhost:${MSSQL_PORTA:-14331};database=$bd;user=h2p360_app;password={App_Teste_9876x};encrypt=true;trustServerCertificate=true"
  [[ $s == *novo-documento* || $s == *fluxo* || $s == documentos || $s == sharepoint ]] && export ANTHROPIC_API_KEY=sk-ant-teste-local-0000 ANTHROPIC_BASE_URL=http://localhost:4010 MOCK=http://localhost:4010
  [[ $s == sharepoint || $s == documentos ]] && export M365_URL_TESTE=http://localhost:4011 M365_TENANT_ID=inquilino M365_CLIENT_ID=app M365_CLIENT_SECRET=segredo-teste
  [[ $s == *tabelas* || $s == *financeiro* ]] && export TOCONLINE_URL_TESTE=http://localhost:4012
  [[ $s == nif ]] && export NIFPT_API_KEY=chave-de-teste
  node node_modules/next/dist/bin/next start >"$LOGS/$s.next.log" 2>&1 & n=$!
  for _ in $(seq 60); do curl -so /dev/null "http://localhost:$p/login" && break; sleep 0.5; done
  : >"$LOGS/$s.log"
  for t in ${s//+/ }; do BD=$bd BASE="http://localhost:$p" node "testes/$t-e2e.mjs" >>"$LOGS/$s.log" 2>&1 || r=1; done
  kill "$n" 2>/dev/null
  if [[ $DATABASE_URL == sqlserver:* && $s == seguranca ]]; then
    BD_SQLSERVER_TESTE=$DATABASE_URL npx vitest run testes/unit/bd-sqlserver.test.ts >"$LOGS/$s.bd.log" 2>&1 || { r=1; grep -A30 FAIL "$LOGS/$s.bd.log" >>"$LOGS/$s.log"; }
  fi
  if [ $r = 0 ]; then echo "OK      $s ($(grep -c '^✓' "$LOGS/$s.log") testes)"; else echo "FALHOU  $s"; grep -v '^✓' "$LOGS/$s.log" | head -20; fi
  return $r
}
porta=3100; falhou=0; pids=()
for s in "${SUITES[@]}"; do
  porta=$((porta + 1))
  while [ "$(jobs -rp | grep -vcE "^($mock|$graph|$toc)$")" -ge 4 ]; do sleep 0.5; done
  uma "$s" "$porta" "$(nome_bd "$s")" & pids+=($!)
done
for p in "${pids[@]}"; do wait "$p" || falhou=1; done
exit $falhou
