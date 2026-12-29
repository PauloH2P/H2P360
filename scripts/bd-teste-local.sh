#!/usr/bin/env bash
# Cria uma base de dados Postgres local para testes, com as migrações do projeto.
# Simula o mínimo do Supabase (esquema auth, papéis anon/authenticated) para as migrações antigas correrem.
# Uso: PGHOST=... PGPORT=... PGUSER=postgres scripts/bd-teste-local.sh [nome_bd] [password_app]
set -euo pipefail
BD=${1:-h2p360_teste}
PW=${2:-teste_local}
DIR=$(cd "$(dirname "$0")/.." && pwd)
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $BD" -c "create database $BD"
psql -v ON_ERROR_STOP=1 -q -d "$BD" <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, encrypted_password text,
  last_sign_in_at timestamptz, banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $f$ select null::uuid $f$;
SQL
for f in 0001_base_ferramentas 0002_endurecer_funcoes 0003_frota 0004_autenticacao_propria 0005_migrar_contas_supabase 0006_fechar_api_supabase 0007_perfis_permissoes 0008_menus 0009_dashboard 0010_niveis_menus 0011_perfis_qas_comercial 0012_obras_empresas_horas_documentos 0013_compras 0014_pessoas_documentos 0015_ficha_trabalhador 0016_nif_cache 0017_tabelas_auxiliares 0018_documentos 0020_fluxo_comercial_producao 0021_compras_historico 0022_emails_padrao 0023_tipos_fornecedor 0024_guias_transporte 0025_distribuicao 0026_orcamento_pedido 0027_permissoes_por_pagina 0028_documentos_obra_trabalhos_mais 0029_financeiro 0030_qas_ferias_formacoes 0031_mapas_sharepoint_autos_horas 0032_precos_fornecedor 0033_fornecedor_equipamentos; do
  psql -v ON_ERROR_STOP=1 -q -d "$BD" -f "$DIR/supabase/migrations/$f.sql"
done
psql -v ON_ERROR_STOP=1 -q -d "$BD" -c "alter role h2p360_app login password '$PW'"
echo "BD $BD pronta"
