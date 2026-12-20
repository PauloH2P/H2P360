-- Menus da app editáveis pelo administrador (página BACKOFFICE > Menus).
-- Áreas no topo (menu_areas) e submenus no lateral (menu_itens). Aditiva: a app funciona com ou sem estas tabelas
-- (sem elas usa os menus que estão no código).

create table if not exists public.menu_areas (
  codigo  text primary key check (codigo ~ '^[a-z][a-z0-9-]{1,30}$'),
  rotulo  text not null check (length(rotulo) between 1 and 30),   -- no topo, em maiúsculas
  titulo  text not null check (length(titulo) between 1 and 80),   -- título da página da área
  ordem   int  not null default 0,
  visivel boolean not null default true
);

create table if not exists public.menu_itens (
  id          uuid primary key default gen_random_uuid(),
  area_codigo text not null references public.menu_areas(codigo) on update cascade,
  rotulo      text not null check (length(rotulo) between 1 and 60),
  pagina      text check (pagina is null or pagina ~ '^[a-z][a-z0-9-]{1,30}$'),  -- página da app (lista no código); null = "em breve"
  modulo      text not null,                                                     -- permissão usada para itens "em breve"
  ordem       int  not null default 0,
  visivel     boolean not null default true,
  atualizado_em timestamptz not null default now()
);
create unique index if not exists menu_itens_pagina on public.menu_itens (pagina) where pagina is not null;
create index if not exists menu_itens_area on public.menu_itens (area_codigo, ordem);

insert into public.menu_areas (codigo, rotulo, titulo, ordem) values
  ('comercial', 'COMERCIAL', 'Comercial', 10),
  ('producao', 'PRODUÇÃO', 'Produção', 20),
  ('qas', 'QAS', 'Qualidade, Ambiente e Segurança', 30),
  ('financeiro', 'FINANCEIRO', 'Financeiro', 40),
  ('backoffice', 'BACKOFFICE', 'Backoffice', 50)
on conflict (codigo) do nothing;

insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem)
select v.* from (values
  ('comercial', 'Pedidos de orçamento', null, 'comercial', 10),
  ('comercial', 'Propostas', null, 'comercial', 20),
  ('comercial', 'Clientes e donos de obra', null, 'comercial', 30),
  ('comercial', 'Mapas comparativos', null, 'mapas', 40),
  ('producao', 'Obras', null, 'obras', 10),
  ('producao', 'Requisições', null, 'requisicoes', 20),
  ('producao', 'Encomendas', null, 'encomendas', 30),
  ('producao', 'Autos de medição', null, 'autos', 40),
  ('qas', 'Ferramentas', 'ferramentas', 'equipamentos', 10),
  ('qas', 'Viaturas', 'viaturas', 'frota', 20),
  ('qas', 'Documentos e registos', null, 'qas', 30),
  ('qas', 'Não conformidades', null, 'qas', 40),
  ('qas', 'Formações', null, 'qas', 50),
  ('qas', 'EPI', null, 'qas', 60),
  ('qas', 'Auditorias', null, 'qas', 70),
  ('financeiro', 'Custos e margem por obra', null, 'custos', 10),
  ('financeiro', 'Faturação', null, 'autos', 20),
  ('backoffice', 'Colaboradores', 'colaboradores', 'utilizadores', 10),
  ('backoffice', 'Utilizadores', 'utilizadores', 'utilizadores', 20),
  ('backoffice', 'Segurança', 'seguranca', 'seguranca', 30),
  ('backoffice', 'Menus', 'menus', 'utilizadores', 40)
) as v(area_codigo, rotulo, pagina, modulo, ordem)
where not exists (select 1 from public.menu_itens);

-- Acesso: a app lê e altera (só a página de administração escreve, com permissão verificada no servidor).
grant select, insert, update on public.menu_areas, public.menu_itens to h2p360_app;
alter table public.menu_areas enable row level security;
alter table public.menu_itens enable row level security;
do $$
declare t text;
begin
  foreach t in array array['menu_areas', 'menu_itens'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
      execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
    end if;
  end loop;
end $$;
