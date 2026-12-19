-- H2P360 · Fecha o acesso direto à base de dados pela API pública do Supabase (PostgREST).
-- Aplicar DEPOIS de a nova versão da app (autenticação própria) estar em produção.
-- Depois disto, a chave "publishable" do Supabase deixa de dar acesso a qualquer dado.

-- 1) Políticas antigas, baseadas em auth.uid()
drop policy if exists colab_ler on public.colaboradores;
drop policy if exists colab_admin on public.colaboradores;
drop policy if exists ferr_ler on public.ferramentas;
drop policy if exists ferr_admin on public.ferramentas;
drop policy if exists mov_ler on public.movimentos_ferramenta;
drop policy if exists mov_admin on public.movimentos_ferramenta;
drop policy if exists viat_ler on public.viaturas;
drop policy if exists viat_admin on public.viaturas;
drop policy if exists evv_ler on public.eventos_viatura;
drop policy if exists evv_admin on public.eventos_viatura;
drop policy if exists movv_ler on public.movimentos_viatura;
drop policy if exists movv_admin on public.movimentos_viatura;

-- 2) Funções antigas (a lógica passou para a app, com consultas parametrizadas)
drop function if exists public.movimentar_ferramenta(uuid, uuid, text);
drop function if exists public.registar_evento_viatura(uuid, tipo_evento_viatura, date, integer, numeric, text);
drop function if exists public.trocar_viatura(uuid, uuid, text, integer, text);
drop function if exists public.pode_gerir_viatura(uuid);
drop function if exists public.lista_colaboradores();
drop function if exists public.colaborador_atual();
drop function if exists public.is_admin();

-- 3) Ligação ao Supabase Auth: as contas estão agora em public.contas
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'auth') then
    execute 'drop trigger if exists trg_ligar_conta on auth.users';
  end if;
end $$;
drop function if exists public.ligar_conta_colaborador();
alter table public.colaboradores drop constraint if exists colaboradores_user_id_fkey;
alter table public.colaboradores drop column if exists user_id;

-- 4) Os papéis públicos do Supabase (anon, authenticated) deixam de ter qualquer acesso
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
      execute format('revoke all on all functions in schema public from %I', r);
      execute format('alter default privileges in schema public revoke all on tables from %I', r);
      execute format('alter default privileges in schema public revoke all on sequences from %I', r);
      execute format('alter default privileges in schema public revoke all on functions from %I', r);
    end if;
  end loop;
end $$;
revoke all on all functions in schema public from public;
grant execute on function public.set_updated_at() to h2p360_app;
