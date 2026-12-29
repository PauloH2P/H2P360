-- H2P360 · Submenus pedidos pelo Paulo a 2026-12-22 e as páginas que faltavam:
-- COMERCIAL (orçamentos com versões, propostas de fornecedores), PRODUÇÃO (mapas comparativos, bobines),
-- FINANCEIRO (compras, faturação por autos). Só acrescenta tabelas; os submenus que saem ficam escondidos, não apagados.

-- ---------- Orçamentos ----------
create table if not exists public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique check (numero ~ '^[A-Z0-9][A-Z0-9._/-]{1,29}$'),   -- ex.: H2P1241.01
  nome text not null check (length(btrim(nome)) between 2 and 200),              -- nome da empreitada
  cliente_id uuid not null references public.empresas(id) on delete restrict,    -- quem pediu
  pedido_por text,                                                               -- pessoa que fez o pedido
  data_pedido date not null default current_date,
  data_limite date,
  responsavel_id uuid references public.colaboradores(id) on delete set null,
  estado text not null default 'elaboracao' check (estado in ('elaboracao', 'enviado', 'negociacao', 'adjudicado', 'perdido')),
  pasta_sharepoint text check (pasta_sharepoint ~ '^https://'),
  obra_id uuid unique references public.obras(id) on delete set null,            -- obra aberta na adjudicação
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null
);
create index if not exists orcamentos_cliente on public.orcamentos (cliente_id);

create table if not exists public.orcamento_versoes (
  id uuid primary key default gen_random_uuid(),
  orcamento_id uuid not null references public.orcamentos(id) on delete cascade,
  versao int not null check (versao >= 0),                                       -- R0, R1, R2…
  valor numeric(14,2) check (valor >= 0),                                        -- venda, sem IVA
  seco numeric(14,2) check (seco >= 0),                                          -- custo previsto
  data_envio date,
  adjudicada boolean not null default false,
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  unique (orcamento_id, versao)
);
create unique index if not exists orcamento_versoes_adjudicada on public.orcamento_versoes (orcamento_id) where adjudicada;

-- ---------- Mapas comparativos ----------
create table if not exists public.mapas (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras(id) on delete restrict,
  familia_codigo text not null references public.familias(codigo) on update cascade on delete restrict,
  tipo text not null default 'material' check (tipo in ('material', 'mao_obra')),
  objetivo_pct numeric(5,2) not null default 10 check (objetivo_pct between 0 and 100),  -- seco objetivo = seco − x %
  proposta_id uuid,                                                              -- proposta adjudicada
  data_adjudicacao date,
  valor_compra numeric(14,2) check (valor_compra >= 0),
  encomenda_id uuid references public.documentos(id) on delete set null,
  observacoes text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  unique (obra_id, familia_codigo, tipo),
  check ((proposta_id is null) = (data_adjudicacao is null) and (proposta_id is null) = (valor_compra is null))
);

create table if not exists public.mapa_linhas (
  id uuid primary key default gen_random_uuid(),
  mapa_id uuid not null references public.mapas(id) on delete cascade,
  ordem int not null default 0,
  artigo text,                                                                   -- n.º no orçamento (1.1.1)
  descricao text not null check (length(btrim(descricao)) between 1 and 2000),
  unidade text,
  quantidade numeric(14,3) not null check (quantidade > 0),
  venda_unit numeric(14,4) not null default 0 check (venda_unit >= 0),
  seco_unit numeric(14,4) not null default 0 check (seco_unit >= 0)
);
create index if not exists mapa_linhas_mapa on public.mapa_linhas (mapa_id, ordem);

-- ---------- Propostas de fornecedores (para um orçamento ou para um mapa) ----------
create table if not exists public.propostas_fornecedor (
  id uuid primary key default gen_random_uuid(),
  fornecedor_id uuid not null references public.fornecedores(id) on delete restrict,
  orcamento_id uuid references public.orcamentos(id) on delete restrict,
  mapa_id uuid references public.mapas(id) on delete cascade,
  familia_codigo text references public.familias(codigo) on update cascade on delete restrict,
  data_pedido date not null default current_date,
  data_rececao date,
  valor numeric(14,2) check (valor >= 0),                                        -- total, quando não há preços por linha
  link text check (link ~ '^https://'),
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (orcamento_id is not null or mapa_id is not null),
  check (data_rececao is null or data_rececao >= data_pedido),
  unique (mapa_id, fornecedor_id)
);
create index if not exists propostas_orcamento on public.propostas_fornecedor (orcamento_id);
create index if not exists propostas_fornecedor_idx on public.propostas_fornecedor (fornecedor_id);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'mapas_proposta_fk') then
    alter table public.mapas add constraint mapas_proposta_fk foreign key (proposta_id) references public.propostas_fornecedor(id) on delete restrict;
  end if;
end $$;

create table if not exists public.proposta_precos (
  proposta_id uuid not null references public.propostas_fornecedor(id) on delete cascade,
  linha_id uuid not null references public.mapa_linhas(id) on delete cascade,
  preco_unitario numeric(14,4) not null check (preco_unitario >= 0),
  primary key (proposta_id, linha_id)
);
create index if not exists proposta_precos_linha on public.proposta_precos (linha_id);

create or replace view public.mapas_totais with (security_invoker = true) as
select m.id as mapa_id, count(l.id)::int as n_linhas,
       coalesce(sum(round(l.quantidade * l.venda_unit, 2)), 0)::numeric(14,2) as venda,
       coalesce(sum(round(l.quantidade * l.seco_unit, 2)), 0)::numeric(14,2) as seco,
       round(coalesce(sum(round(l.quantidade * l.seco_unit, 2)), 0) * (1 - m.objetivo_pct / 100), 2)::numeric(14,2) as objetivo
  from public.mapas m left join public.mapa_linhas l on l.mapa_id = m.id
 group by m.id;

-- Total da proposta: a soma das linhas com preço; sem preços por linha, o valor indicado.
create or replace view public.propostas_totais with (security_invoker = true) as
select p.id as proposta_id, count(x.linha_id)::int as n_precos,
       case when count(x.linha_id) > 0 then sum(round(l.quantidade * x.preco_unitario, 2)) else p.valor end::numeric(14,2) as total
  from public.propostas_fornecedor p
  left join public.proposta_precos x on x.proposta_id = p.id
  left join public.mapa_linhas l on l.id = x.linha_id
 group by p.id;

-- ---------- Bobines ----------
create table if not exists public.bobines (
  id uuid primary key default gen_random_uuid(),
  matricula text not null check (length(btrim(matricula)) between 1 and 50),
  descricao text,                                                                -- cabo, metros
  fornecedor_id uuid not null references public.fornecedores(id) on delete restrict,
  obra_id uuid references public.obras(id) on delete restrict,                   -- null = armazém (ou já devolvida)
  data_entrada date not null default current_date,
  data_saida date,                                                               -- devolvida ao fornecedor
  doc_tipo text check (doc_tipo in ('guia_transporte', 'guia_remessa', 'fatura')),
  doc_numero text,
  doc_saida text,                                                                -- n.º da guia da devolução
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (data_saida is null or data_saida >= data_entrada),
  unique (fornecedor_id, matricula, data_entrada)
);
create index if not exists bobines_obra on public.bobines (obra_id);
create table if not exists public.movimentos_bobine (
  id uuid primary key default gen_random_uuid(),
  bobine_id uuid not null references public.bobines(id) on delete cascade,
  tipo text not null check (tipo in ('entrada', 'transferencia', 'devolucao')),
  de_obra_id uuid references public.obras(id) on delete set null,
  para_obra_id uuid references public.obras(id) on delete set null,
  data date not null default current_date,
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null
);
create index if not exists movimentos_bobine_idx on public.movimentos_bobine (bobine_id, criado_em desc);

-- ---------- Autos de medição (faturação) ----------
create table if not exists public.autos (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras(id) on delete restrict,
  numero int not null check (numero > 0),
  mes date not null check (extract(day from mes) = 1),
  valor_enviado numeric(14,2) not null check (valor_enviado >= 0),
  data_envio date,
  valor_aprovado numeric(14,2) check (valor_aprovado >= 0),
  data_aprovacao date,
  n_fatura text,
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  unique (obra_id, numero),
  check ((valor_aprovado is null) = (data_aprovacao is null))
);
create index if not exists autos_mes on public.autos (mes);

-- ---------- Acesso ----------
do $$ declare t text; begin
  foreach t in array array['orcamentos', 'orcamento_versoes', 'mapas', 'mapa_linhas', 'propostas_fornecedor', 'proposta_precos', 'bobines', 'movimentos_bobine', 'autos'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
      execute format('grant select, insert, update, delete on public.%I to h2p360_app', t);
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
        execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
      end if;
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select on public.mapas_totais, public.propostas_totais to h2p360_app;
  end if;
end $$;

-- As vistas respeitam o RLS das tabelas (sem isto, a API do Supabase mostrava os totais a quem tivesse a chave pública).
alter view public.documentos_totais set (security_invoker = true);
alter view public.documentos_linhas_estado set (security_invoker = true);

-- Módulo novo "bobines": quem gere ferramentas em todas gere bobines; o encarregado trata das das suas obras.
insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select perfil_codigo, 'bobines', acao, 'todos' from public.permissoes where modulo = 'equipamentos' and ambito = 'todos' and perfil_codigo <> 'ENCARREGADO'
union all
select 'ENCARREGADO', 'bobines', a, 'proprio' from unnest(array['ver', 'criar', 'editar']) a
 where exists (select 1 from public.perfis where codigo = 'ENCARREGADO')
on conflict do nothing;

-- ---------- Documentos: basta requisições, encomendas e faturas de compra ----------
update public.conf_documentos set ativo = false where codigo in ('PC', 'GR');
update public.conf_documentos set nome = 'Fatura de compra' where codigo = 'FF' and nome = 'Fatura de fornecedor';

-- ---------- Submenus ----------
-- A página Subempreiteiros passa a ser Empresas (com os trabalhadores dentro).
update public.menu_itens set pagina = 'empresas' where pagina = 'subempreiteiros'
   and not exists (select 1 from public.menu_itens where pagina = 'empresas');
update public.menu_itens set visivel = false, atualizado_em = now()
 where area_codigo in ('comercial', 'producao', 'qas', 'financeiro', 'backoffice');
do $$ declare r record; begin
  for r in select * from (values
    ('comercial', 'Orçamentos', 'orcamentos', 'comercial', 'ver', 10),
    ('comercial', 'Propostas Fornecedores', 'propostas', 'comercial', 'ver', 20),
    ('producao', 'Clientes', 'clientes', 'empresas', 'ver', 10),
    ('producao', 'Fornecedores', 'fornecedores', 'encomendas', 'ver', 20),
    ('producao', 'Obras', 'obras', 'obras', 'ver', 30),
    ('producao', 'Mapa Comparativo', 'mapas', 'mapas', 'ver', 40),
    ('producao', 'Documentos', 'documentos-emitidos', 'encomendas', 'ver', 50),
    ('producao', 'Registo de Horas', 'horas', 'horas', 'ver', 60),
    ('producao', 'Controlo de Bobines', 'bobines', 'bobines', 'ver', 70),
    ('producao', 'Moradas de Descarga', 'moradas', 'encomendas', 'ver', 80),
    ('qas', 'Empresas', 'empresas', 'empresas', 'ver', 10),
    ('qas', 'Documentação e Registos', 'documentos', 'qas', 'ver', 20),
    ('qas', 'Viaturas', 'viaturas', 'frota', 'ver', 30),
    ('qas', 'Ferramentas', 'ferramentas', 'equipamentos', 'ver', 40),
    ('financeiro', 'Compras', 'compras', 'mapas', 'ver', 10),
    ('financeiro', 'Faturação', 'faturacao', 'autos', 'ver', 20),
    ('financeiro', 'Análise', 'analise', 'custos', 'ver', 30),
    ('backoffice', 'Artigos', 'artigos', 'encomendas', 'ver', 10),
    ('backoffice', 'Famílias', 'familias', 'encomendas', 'ver', 20),
    ('backoffice', 'Utilizadores', 'utilizadores', 'utilizadores', 'gerir', 30),
    ('backoffice', 'Conf. Documentos', 'conf-documentos', 'encomendas', 'gerir', 40),
    ('backoffice', 'Séries', 'series', 'encomendas', 'gerir', 50),
    ('backoffice', 'Tipos de Documentos', 'tipos-documento', 'qas', 'gerir', 60),
    ('backoffice', 'Unidades de Medida', 'unidades-medida', 'encomendas', 'editar', 70),
    ('backoffice', 'Acréscimo das Horas', 'fatores-horas', 'custos', 'gerir', 80),
    ('backoffice', 'Menus', 'menus', 'utilizadores', 'gerir', 90),
    ('backoffice', 'Níveis de Acesso', 'niveis', 'utilizadores', 'gerir', 100),
    ('backoffice', 'Segurança', 'seguranca', 'seguranca', 'ver', 110),
    ('backoffice', 'Configurações', 'configuracoes', 'utilizadores', 'gerir', 120)
  ) as v(area, rotulo, pagina, modulo, acao, ordem) loop
    update public.menu_itens set area_codigo = r.area, rotulo = r.rotulo, modulo = r.modulo, ordem = r.ordem, visivel = true, atualizado_em = now()
     where pagina = r.pagina;
    if not found then
      insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
      values (r.area, r.rotulo, r.pagina, r.modulo, r.ordem,
        coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                   where p.codigo = 'ADMIN' or exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo and x.modulo = r.modulo and x.acao = r.acao
                                    and (x.ambito = 'todos' or r.pagina = 'bobines'))), '{ADMIN}'));
    end if;
  end loop;
end $$;
-- O colaborador tinha o submenu Requisições: passa a entrar por Documentos (só vê e cria as suas requisições).
update public.menu_itens d set perfis = (select array_agg(distinct x) from unnest(d.perfis || r.perfis) x)
  from public.menu_itens r where d.pagina = 'documentos-emitidos' and r.pagina = 'requisicoes' and d.perfis is not null and r.perfis is not null;
