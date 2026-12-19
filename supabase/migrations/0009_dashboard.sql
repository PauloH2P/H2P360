-- Indicadores que cada pessoa escolhe ver no DASHBOARD. Aditiva: sem esta tabela a app mostra os indicadores por omissão.
create table if not exists public.dashboard_preferencias (
  colaborador_id uuid primary key references public.colaboradores(id) on delete cascade,
  indicadores    text[] not null default '{}' check (cardinality(indicadores) <= 50),
  atualizado_em  timestamptz not null default now()
);

-- Área DASHBOARD no topo (sem submenus). Já existe se foi criada na página Menus.
insert into public.menu_areas (codigo, rotulo, titulo, ordem)
select 'dashboard', 'DASHBOARD', 'Dashboard', 5
 where exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'menu_areas')
on conflict (codigo) do nothing;

grant select, insert, update on public.dashboard_preferencias to h2p360_app;
alter table public.dashboard_preferencias enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dashboard_preferencias' and policyname = 'app_tudo') then
    create policy app_tudo on public.dashboard_preferencias for all to h2p360_app using (true) with check (true);
  end if;
end $$;
