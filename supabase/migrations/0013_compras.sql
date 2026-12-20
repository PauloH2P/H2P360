-- H2P360 · Compras (nova versão do Portal H2P, docs/analise-portal-interno.md)
-- Famílias, fornecedores (com as famílias que fornecem), artigos, encomendas com linhas,
-- guias de entrada e faturas do fornecedor. Precisa da 0012 (tabela public.obras).
-- SQL standard (sem funções do Supabase) para poder passar para o servidor próprio.

create table if not exists public.familias (
  codigo text primary key check (codigo ~ '^[A-Z0-9][A-Z0-9_.-]{0,19}$'),
  nome text not null,
  ativa boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  codigo_erp text unique,                 -- n.º do fornecedor no ERP (para cruzar na integração)
  nome text not null,
  nif text unique check (nif ~ '^[0-9]{9}$'),
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telemovel text,
  telefone text,
  contacto text,                          -- pessoa de contacto
  morada text,
  codigo_postal text check (codigo_postal is null or codigo_postal ~ '^[0-9]{4}-[0-9]{3}$'),
  localidade text,
  condicoes_pagamento text,               -- ex.: 30 dias, pronto pagamento
  ativo boolean not null default true,
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fornecedores_nome on public.fornecedores (lower(nome));

-- Que famílias cada fornecedor fornece: gera as listas para os pedidos de cotação.
create table if not exists public.fornecedor_familias (
  fornecedor_id uuid not null references public.fornecedores(id) on delete cascade,
  familia_codigo text not null references public.familias(codigo) on update cascade,
  primary key (fornecedor_id, familia_codigo)
);
create index if not exists fornecedor_familias_fam on public.fornecedor_familias (familia_codigo);

create table if not exists public.artigos (
  id uuid primary key default gen_random_uuid(),
  referencia text not null unique,
  designacao text not null,
  familia_codigo text references public.familias(codigo) on update cascade,
  unidade text not null default 'un',
  preco_custo numeric(12,4),              -- último preço de custo (atualizado pelas guias de entrada)
  preco_atualizado_em date,
  visivel_app boolean not null default true,  -- aparece nas requisições de obra
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists artigos_familia on public.artigos (familia_codigo);

-- Encomendas a fornecedores. Estados:
-- rascunho → enviada → parcial (já chegou parte) → entregue (guias cobrem tudo) → faturada; ou anulada.
create table if not exists public.encomendas (
  id uuid primary key default gen_random_uuid(),
  ano smallint not null,
  numero integer not null,                -- sequencial por ano: ENC 2026/0001
  obra_id uuid references public.obras(id) on delete restrict,
  fornecedor_id uuid not null references public.fornecedores(id) on delete restrict,
  data date not null default current_date,
  data_entrega_prevista date,
  local_entrega text,
  contacto_obra text,                     -- quem recebe em obra
  condicoes text,
  estado text not null default 'rascunho'
    check (estado in ('rascunho', 'enviada', 'parcial', 'entregue', 'faturada', 'anulada')),
  enviada_em timestamptz,
  notas text,
  criado_por uuid references public.colaboradores(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ano, numero)
);
create index if not exists encomendas_obra on public.encomendas (obra_id);
create index if not exists encomendas_fornecedor on public.encomendas (fornecedor_id);
create index if not exists encomendas_estado on public.encomendas (estado, data desc);

create table if not exists public.encomenda_linhas (
  id uuid primary key default gen_random_uuid(),
  encomenda_id uuid not null references public.encomendas(id) on delete cascade,
  ordem integer not null default 0,
  artigo_id uuid references public.artigos(id) on delete set null,
  descricao text not null,
  unidade text not null default 'un',
  quantidade numeric(12,3) not null check (quantidade > 0),
  preco_unitario numeric(12,4) not null default 0 check (preco_unitario >= 0),
  desconto_pct numeric(5,2) not null default 0 check (desconto_pct between 0 and 100),
  total numeric(14,2) generated always as (round(quantidade * preco_unitario * (1 - desconto_pct / 100), 2)) stored
);
create index if not exists encomenda_linhas_enc on public.encomenda_linhas (encomenda_id, ordem);

-- Guias de entrada (o que chegou, linha a linha).
create table if not exists public.guias_entrada (
  id uuid primary key default gen_random_uuid(),
  encomenda_id uuid not null references public.encomendas(id) on delete cascade,
  numero_guia text not null,              -- n.º da guia do fornecedor
  data date not null default current_date,
  notas text,
  criado_por uuid references public.colaboradores(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (encomenda_id, numero_guia)
);

create table if not exists public.guia_linhas (
  guia_id uuid not null references public.guias_entrada(id) on delete cascade,
  linha_id uuid not null references public.encomenda_linhas(id) on delete cascade,
  quantidade numeric(12,3) not null check (quantidade > 0),
  primary key (guia_id, linha_id)
);
create index if not exists guia_linhas_linha on public.guia_linhas (linha_id);

-- Faturas do fornecedor associadas à encomenda.
create table if not exists public.faturas_fornecedor (
  id uuid primary key default gen_random_uuid(),
  encomenda_id uuid not null references public.encomendas(id) on delete cascade,
  numero text not null,
  data date not null,
  valor numeric(14,2) not null check (valor >= 0),  -- sem IVA
  notas text,
  criado_por uuid references public.colaboradores(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (encomenda_id, numero)
);

-- Totais por encomenda: encomendado, recebido (guias) e faturado.
create or replace view public.encomendas_totais as
select e.id as encomenda_id,
       coalesce((select sum(l.total) from public.encomenda_linhas l where l.encomenda_id = e.id), 0)::numeric(14,2) as total,
       coalesce((select sum(round(gl.quantidade * l.preco_unitario * (1 - l.desconto_pct / 100), 2))
                   from public.guia_linhas gl join public.encomenda_linhas l on l.id = gl.linha_id
                  where l.encomenda_id = e.id), 0)::numeric(14,2) as recebido,
       coalesce((select sum(f.valor) from public.faturas_fornecedor f where f.encomenda_id = e.id), 0)::numeric(14,2) as faturado,
       (select count(*) from public.encomenda_linhas l where l.encomenda_id = e.id)::int as n_linhas
  from public.encomendas e;

do $$
declare t text;
begin
  foreach t in array array['fornecedores', 'artigos', 'encomendas'] loop
    if not exists (select 1 from pg_trigger where tgname = 'trg_' || t || '_updated') then
      execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', 'trg_' || t || '_updated', t);
    end if;
  end loop;
end $$;

-- Acesso: a app lê e escreve (as permissões verificam-se no servidor, módulo "encomendas").
grant select, insert, update, delete on public.familias, public.fornecedores, public.fornecedor_familias, public.artigos,
  public.encomendas, public.encomenda_linhas, public.guias_entrada, public.guia_linhas, public.faturas_fornecedor to h2p360_app;
grant select on public.encomendas_totais to h2p360_app;
do $$
declare t text;
begin
  foreach t in array array['familias', 'fornecedores', 'fornecedor_familias', 'artigos', 'encomendas', 'encomenda_linhas',
                           'guias_entrada', 'guia_linhas', 'faturas_fornecedor'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
      execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
    end if;
  end loop;
end $$;

-- Menus: Encomendas passa a abrir a página; Fornecedores e Artigos entram na PRODUÇÃO; custos no FINANCEIRO.
update public.menu_itens set pagina = 'encomendas' where pagina is null and modulo = 'encomendas' and rotulo = 'Encomendas';
update public.menu_itens set pagina = 'custos' where pagina is null and modulo = 'custos' and rotulo = 'Custos e margem por obra';
insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
select 'producao', v.rotulo, v.pagina, 'encomendas', v.ordem,
       coalesce((select perfis from public.menu_itens where pagina = 'encomendas' limit 1), '{ADMIN}')
  from (values ('Fornecedores', 'fornecedores', 32), ('Artigos', 'artigos', 34)) as v(rotulo, pagina, ordem)
 where not exists (select 1 from public.menu_itens m where m.pagina = v.pagina);
