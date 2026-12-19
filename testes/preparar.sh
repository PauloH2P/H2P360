#!/usr/bin/env bash
# Prepara BD local + build para os testes de segurança. Requer Postgres local (PGHOST/PGPORT/PGUSER).
set -euo pipefail
DIR=$(cd "$(dirname "$0")/.." && pwd)
"$DIR/scripts/bd-teste-local.sh" h2p360_teste teste_local
psql -v ON_ERROR_STOP=1 -q -d h2p360_teste -f "$DIR/testes/semear.sql"
