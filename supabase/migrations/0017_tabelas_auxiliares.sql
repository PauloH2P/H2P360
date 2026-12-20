-- H2P360 · Tabelas auxiliares do ficheiro H2P360_modulos_tabelas.md (secções 2 a 6, 9 e 4):
-- unidades de medida, marca e preços 1-3 nos artigos, código postal nas obras,
-- moradas de carga/descarga (ligadas depois aos documentos) e configurações chave/valor.
-- Só acrescenta: nada é apagado. SQL standard para o servidor próprio.

create table if not exists public.unidades_medida (
  codigo text primary key check (codigo ~ '^[A-Za-z0-9²³]{1,10}$'),
  designacao text not null check (length(btrim(designacao)) between 1 and 60)
);
insert into public.unidades_medida (codigo, designacao) values
  ('un', 'Unidade'), ('m', 'Metro'), ('m2', 'Metro quadrado'), ('m3', 'Metro cúbico'), ('ml', 'Metro linear'),
  ('kg', 'Quilograma'), ('t', 'Tonelada'), ('l', 'Litro'), ('cx', 'Caixa'), ('rolo', 'Rolo'), ('cj', 'Conjunto'),
  ('vg', 'Valor global'), ('h', 'Hora'), ('dia', 'Dia')
on conflict (codigo) do nothing;
-- Unidades que já existam nos artigos e nas linhas de encomenda ficam também na tabela.
insert into public.unidades_medida (codigo, designacao)
select distinct unidade, unidade from public.artigos where unidade is not null
on conflict (codigo) do nothing;
insert into public.unidades_medida (codigo, designacao)
select distinct unidade, unidade from public.encomenda_linhas where unidade is not null
on conflict (codigo) do nothing;

alter table public.artigos
  add column if not exists marca text check (marca is null or length(marca) <= 100),
  add column if not exists preco1 numeric(14,4) check (preco1 is null or preco1 >= 0),
  add column if not exists preco2 numeric(14,4) check (preco2 is null or preco2 >= 0),
  add column if not exists preco3 numeric(14,4) check (preco3 is null or preco3 >= 0);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'artigos_unidade_fk') then
    alter table public.artigos add constraint artigos_unidade_fk
      foreign key (unidade) references public.unidades_medida(codigo) on update cascade on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'encomenda_linhas_unidade_fk') then
    alter table public.encomenda_linhas add constraint encomenda_linhas_unidade_fk
      foreign key (unidade) references public.unidades_medida(codigo) on update cascade on delete restrict;
  end if;
end $$;

alter table public.obras
  add column if not exists codigo_postal text check (codigo_postal is null or codigo_postal ~ '^[0-9]{4}-[0-9]{3}$');

create table if not exists public.moradas_carga_descarga (
  id uuid primary key default gen_random_uuid(),
  descricao text not null check (length(btrim(descricao)) between 2 and 120),
  morada text,
  localidade text,
  codigo_postal text check (codigo_postal is null or codigo_postal ~ '^[0-9]{4}-[0-9]{3}$'),
  distrito text,
  contacto text,                 -- nome da pessoa
  telemovel text,
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  codigo_pais text not null default 'PT' check (codigo_pais ~ '^[A-Z]{2}$'),
  pais text not null default 'Portugal',
  observacoes text,
  obra_id uuid references public.obras(id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index if not exists moradas_obra on public.moradas_carga_descarga (obra_id);

-- Configurações gerais (chave/valor). Os segredos nunca voltam ao browser.
create table if not exists public.configuracoes (
  chave text primary key check (chave ~ '^[a-z0-9_]{2,50}$'),
  valor text,
  segredo boolean not null default false,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.colaboradores(id) on delete set null
);
insert into public.configuracoes (chave, valor, segredo) values
  ('pasta_obras', null, false), ('nifpt_api_key', null, true)
on conflict (chave) do nothing;

alter table public.unidades_medida enable row level security;
alter table public.moradas_carga_descarga enable row level security;
alter table public.configuracoes enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select, insert, update, delete on public.unidades_medida, public.moradas_carga_descarga to h2p360_app;
    grant select, insert, update on public.configuracoes to h2p360_app;
  end if;
end $$;
do $$ declare t text; begin
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    foreach t in array array['unidades_medida', 'moradas_carga_descarga', 'configuracoes'] loop
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
        execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
      end if;
    end loop;
  end if;
end $$;

-- Menus novos: Famílias e Moradas de descarga (PRODUÇÃO), Unidades de medida e Configurações (BACKOFFICE).
insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
select v.area, v.rotulo, v.pagina, v.modulo, v.ordem,
       coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                  where exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo
                                   and x.modulo = v.modulo and x.acao = v.acao and x.ambito = 'todos')), '{ADMIN}')
  from (values ('producao', 'Famílias', 'familias', 'encomendas', 'ver', 75),
               ('producao', 'Moradas de descarga', 'moradas', 'encomendas', 'ver', 76),
               ('backoffice', 'Unidades de medida', 'unidades-medida', 'encomendas', 'editar', 70),
               ('backoffice', 'Configurações', 'configuracoes', 'utilizadores', 'gerir', 80)) as v(area, rotulo, pagina, modulo, acao, ordem)
 where exists (select 1 from public.menu_areas where codigo = v.area)
   and not exists (select 1 from public.menu_itens where pagina = v.pagina);
update public.menu_itens set rotulo = 'Artigos', atualizado_em = now() where pagina = 'artigos' and rotulo = 'Artigos e famílias';
