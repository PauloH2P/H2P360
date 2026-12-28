-- FINANCEIRO (pedido do Paulo, 2026-12-28): faturas de venda do TOConline, custos de estrutura por mês
-- e autos de medição com as linhas do contrato, quantidade do mês e acumulado.

-- ---------- Faturas de venda ----------
-- Vêm do TOConline (sincronização) e do ficheiro dos centros de custo (que diz a obra de cada fatura). O número é a chave comum.
create table if not exists public.faturas_venda (
  id uuid primary key default gen_random_uuid(),
  toconline_id text unique,
  numero text not null unique check (length(btrim(numero)) between 3 and 60),    -- FT 2026/12
  tipo text not null check (tipo in ('FT', 'FS', 'FR', 'NC', 'ND')),
  data date not null,
  cliente_nome text,
  cliente_nif text,
  total_liquido numeric(14,2) not null,                                          -- sem IVA; negativo nas notas de crédito
  pendente numeric(14,2),
  referencia text,
  anulada boolean not null default false,
  obra_id uuid references public.obras(id) on delete set null,
  obra_origem text check (obra_origem in ('referencia', 'contabilidade', 'manual')),
  atualizado_em timestamptz not null default now()
);
create index if not exists faturas_venda_data on public.faturas_venda (data);
create index if not exists faturas_venda_obra on public.faturas_venda (obra_id);

-- ---------- Estrutura ----------
create table if not exists public.estrutura_mensal (
  mes date primary key check (extract(day from mes) = 1),
  valor numeric(14,2) not null,
  importado_em timestamptz not null default now(),
  importado_por uuid references public.colaboradores(id) on delete set null
);

-- ---------- Autos de medição ----------
create table if not exists public.contrato_linhas (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras(id) on delete cascade,
  tipo text not null default 'contratual' check (tipo in ('contratual', 'trabalhos_mais')),
  ordem int not null,
  artigo text,
  descricao text not null check (length(btrim(descricao)) between 1 and 2000),
  unidade text,
  quantidade numeric,                                                            -- null = título de capítulo
  preco_unit numeric,
  check ((quantidade is null) = (preco_unit is null))
);
create index if not exists contrato_linhas_obra on public.contrato_linhas (obra_id, tipo, ordem);

alter table public.autos add column if not exists tipo text not null default 'contratual' check (tipo in ('contratual', 'trabalhos_mais'));
alter table public.autos drop constraint if exists autos_obra_id_numero_key;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'autos_obra_tipo_numero_key') then
    alter table public.autos add constraint autos_obra_tipo_numero_key unique (obra_id, tipo, numero);
  end if;
end $$;

create table if not exists public.auto_linhas (
  auto_id uuid not null references public.autos(id) on delete cascade,
  linha_id uuid not null references public.contrato_linhas(id) on delete restrict,
  quantidade numeric not null check (quantidade <> 0),                           -- do mês; negativa = acerto
  primary key (auto_id, linha_id)
);
create index if not exists auto_linhas_linha on public.auto_linhas (linha_id);

do $$ declare t text; begin
  foreach t in array array['faturas_venda', 'estrutura_mensal', 'contrato_linhas', 'auto_linhas'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
      execute format('grant select, insert, update, delete on public.%I to h2p360_app', t);
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
        execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
      end if;
    end if;
  end loop;
end $$;

-- ---------- Importar os centros de custo em Análise: quem geria os custos e já vê a página (permissões por página da 0027) ----------
insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select c.perfil_codigo, 'analise', 'gerir', 'todos' from public.permissoes c
  join public.permissoes a on a.perfil_codigo = c.perfil_codigo and a.modulo = 'analise' and a.acao = 'ver' and a.ambito = 'todos'
 where c.modulo = 'custos' and c.acao = 'gerir' and c.ambito = 'todos'
on conflict do nothing;
