-- H2P360 · Autenticação própria (independente do Supabase Auth)
-- Postgres standard: corre igual no Supabase e num servidor próprio.
-- A app liga-se à base de dados com o papel h2p360_app (DATABASE_URL) e faz ela própria
-- o controlo de acessos. A palavra-passe do papel NÃO está aqui: define-se à parte com
--   alter role h2p360_app login password '...';

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    create role h2p360_app nologin;
  end if;
end $$;

-- Conta de login: uma por colaborador. O email de login é o do colaborador.
create table if not exists public.contas (
  colaborador_id uuid primary key references public.colaboradores(id) on delete cascade,
  password_hash text not null,
  falhas_seguidas integer not null default 0,
  bloqueada_ate timestamptz,
  password_alterada_em timestamptz not null default now(),
  ultimo_acesso timestamptz,
  criada_em timestamptz not null default now()
);

-- Sessões no servidor. Guardamos só o SHA-256 do token (o token fica no cookie).
create table if not exists public.sessoes (
  token_hash text primary key,
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  criada_em timestamptz not null default now(),
  expira_em timestamptz not null,
  ultimo_uso timestamptz not null default now(),
  ip text,
  user_agent text
);
create index if not exists sessoes_colaborador on public.sessoes (colaborador_id);
create index if not exists sessoes_expira on public.sessoes (expira_em);

-- Links para definir / redefinir a password (uso único, com validade).
create table if not exists public.tokens_password (
  token_hash text primary key,
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  tipo text not null check (tipo in ('redefinir', 'primeiro')),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  usado_em timestamptz,
  criado_por uuid references public.colaboradores(id) on delete set null
);
create index if not exists tokens_password_colaborador on public.tokens_password (colaborador_id);

-- Registo de segurança (logins, falhas, bloqueios, ações de administrador…)
create table if not exists public.eventos_seguranca (
  id bigint generated always as identity primary key,
  tipo text not null,
  nivel text not null default 'info' check (nivel in ('info', 'aviso', 'critico')),
  colaborador_id uuid references public.colaboradores(id) on delete set null,
  email text,
  ip text,
  user_agent text,
  detalhe jsonb,
  created_at timestamptz not null default now()
);
create index if not exists eventos_seguranca_data on public.eventos_seguranca (created_at desc);
create index if not exists eventos_seguranca_tipo on public.eventos_seguranca (tipo, created_at desc);

-- Limite de pedidos (janela fixa), partilhado entre instâncias do servidor.
create table if not exists public.limites_pedidos (
  chave text primary key,
  janela_inicio timestamptz not null default now(),
  contagem integer not null default 0
);

-- Permissões do papel da app: só o necessário, só no esquema public.
grant usage on schema public to h2p360_app;
grant select, insert, update, delete on all tables in schema public to h2p360_app;
grant usage, select on all sequences in schema public to h2p360_app;
alter default privileges in schema public grant select, insert, update, delete on tables to h2p360_app;
alter default privileges in schema public grant usage, select on sequences to h2p360_app;

-- RLS ligado em todas as tabelas: o papel da app tem acesso total (o controlo é feito na app);
-- qualquer outro papel sem política explícita fica sem acesso.
do $$
declare t text;
begin
  foreach t in array array['colaboradores','ferramentas','movimentos_ferramenta','viaturas','eventos_viatura',
                           'movimentos_viatura','contas','sessoes','tokens_password','eventos_seguranca','limites_pedidos']
  loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_total') then
      execute format('create policy app_total on public.%I for all to h2p360_app using (true) with check (true)', t);
    end if;
  end loop;
end $$;
