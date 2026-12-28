-- Distribuição dos funcionários pelas obras (pedido do Paulo, 2026-12-27): quem está previsto em cada obra, dia a dia.
-- Cada linha é um funcionário ou uma empresa inteira (serve também para subempreiteiros sem funcionários registados).
-- É o plano; as horas feitas continuam em registos_horas. A mesma pessoa pode estar em duas obras no mesmo dia (a app avisa).
create table if not exists public.distribuicao_obras (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  colaborador_id uuid references public.colaboradores(id) on delete cascade,
  empresa_id uuid references public.empresas(id) on delete cascade,
  obra_id uuid not null references public.obras(id) on delete cascade,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (num_nonnulls(colaborador_id, empresa_id) = 1),
  unique (data, colaborador_id, obra_id),
  unique (data, empresa_id, obra_id)
);
create index if not exists distribuicao_obras_obra on public.distribuicao_obras (obra_id, data);
create index if not exists distribuicao_obras_colab on public.distribuicao_obras (colaborador_id);
create index if not exists distribuicao_obras_empresa on public.distribuicao_obras (empresa_id);
alter table public.distribuicao_obras enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select, insert, update, delete on public.distribuicao_obras to h2p360_app;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'distribuicao_obras' and policyname = 'app_tudo') then
      create policy app_tudo on public.distribuicao_obras for all to h2p360_app using (true) with check (true);
    end if;
  end if;
end $$;

-- Submenu a seguir a Obras, para os perfis que veem todas as obras.
insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
select 'producao', 'Funcionários por Obra', 'distribuicao', 'obras', 35,
       coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                  where p.codigo = 'ADMIN' or exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo and x.modulo = 'obras' and x.acao = 'ver' and x.ambito = 'todos')), '{ADMIN}')
 where not exists (select 1 from public.menu_itens where pagina = 'distribuicao');
