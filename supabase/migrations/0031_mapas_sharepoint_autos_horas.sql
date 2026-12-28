-- Pedidos do Paulo de 2026-12-28, segunda parte.

-- ---------- Mapas comparativos: Excel na pasta da obra (04_COMPRAS/41_MAPAS COMPARATIVOS/<família>) ----------
-- excel_id é o ficheiro no SharePoint; excel_erro diz porque é que a última atualização falhou.
alter table public.mapas
  add column if not exists excel_id text,
  add column if not exists excel_link text,
  add column if not exists excel_em timestamptz,
  add column if not exists excel_erro text;

-- ---------- Autos de horas dos subempreiteiros (método do projeto Folhas_Ponto) ----------
create table if not exists public.autos_horas (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras(id) on delete restrict,
  empresa_id uuid not null references public.empresas(id) on delete restrict,
  inicio date not null,
  fim date not null,
  horas_original numeric(10,2),      -- totais escritos no mapa do subempreiteiro, para conferir
  valor_original numeric(14,2),
  observacoes text,
  original_nome text,                -- mapa enviado pelo subempreiteiro
  original_link text,
  excel_id text,
  excel_link text,
  excel_em timestamptz,
  excel_erro text,
  validado_em timestamptz,
  validado_por uuid references public.colaboradores(id) on delete set null,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (fim >= inicio and fim - inicio <= 62)
);
create index if not exists autos_horas_obra on public.autos_horas (obra_id, inicio);
create index if not exists autos_horas_empresa on public.autos_horas (empresa_id, inicio);

create table if not exists public.autos_horas_linhas (
  auto_id uuid not null references public.autos_horas(id) on delete cascade,
  data date not null,
  funcionario text not null check (length(btrim(funcionario)) between 1 and 120),
  colaborador_id uuid references public.colaboradores(id) on delete set null,
  ordem int not null,
  horas numeric(5,2) not null check (horas > 0 and horas <= 24),
  valor_hora numeric(8,2) not null check (valor_hora > 0),
  primary key (auto_id, data, funcionario)
);
create index if not exists autos_horas_linhas_colab on public.autos_horas_linhas (colaborador_id);

do $$ declare t text; begin
  foreach t in array array['autos_horas', 'autos_horas_linhas'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
      execute format('grant select, insert, update, delete on public.%I to h2p360_app', t);
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
        execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
      end if;
    end if;
  end loop;
end $$;

-- Os perfis começam com o que já podem fazer nos mapas comparativos (também mostram preços de subempreiteiros).
insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select perfil_codigo, 'autos_horas', acao, ambito from public.permissoes
 where modulo = 'mapas' and ambito = 'todos' and acao in ('ver', 'criar', 'editar', 'aprovar', 'anular')
on conflict do nothing;

insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
select 'producao', 'Autos de Subempreiteiros', 'autos-horas', 'autos_horas',
       coalesce((select max(ordem) + 1 from public.menu_itens where pagina = 'horas'), 75),
       coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                  where p.codigo = 'ADMIN' or exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo and x.modulo = 'autos_horas' and x.acao = 'ver')), '{ADMIN}')
 where not exists (select 1 from public.menu_itens where pagina = 'autos-horas');
