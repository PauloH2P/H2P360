-- Fases 1 e 2 da nova estrutura (pedido do Paulo, 2026-12-20):
--  1. Pessoas numa só lista: colaboradores = trabalhadores de uma empresa (a H2P é a empresa própria, os
--     subempreiteiros têm os seus). Qualquer trabalhador pode ter conta e perfil. A tabela trabalhadores desaparece.
--     As obras são atribuídas a subempreiteiros (obra_empresas) e depois a trabalhadores (obra_trabalhadores).
--  2. Documentos em três tabelas (obra, subempreiteiro, trabalhador) e tipos de documento editáveis,
--     com dias de aviso antes da validade e indicação de obrigatório.
-- Em produção as tabelas trabalhadores, documentos e registos_horas estavam vazias; mesmo assim os dados são copiados.

-- ---------- Empresa própria ----------
alter table public.empresas add column if not exists e_propria boolean not null default false;
alter table public.empresas drop constraint if exists empresas_check;
alter table public.empresas drop constraint if exists empresas_tipo;
alter table public.empresas add constraint empresas_tipo check (e_propria or e_cliente or e_dono_obra or e_subempreiteiro);
create unique index if not exists empresas_uma_propria on public.empresas ((true)) where e_propria;
insert into public.empresas (nome, e_propria)
select 'H2Plus Energy Lda', true
 where not exists (select 1 from public.empresas where e_propria)
   and not exists (select 1 from public.empresas where lower(btrim(nome)) = 'h2plus energy lda');
update public.empresas set e_propria = true
 where lower(btrim(nome)) = 'h2plus energy lda' and not exists (select 1 from public.empresas where e_propria);

-- ---------- Colaboradores = trabalhadores ----------
alter table public.colaboradores add column if not exists empresa_id uuid references public.empresas(id) on delete restrict;
alter table public.colaboradores add column if not exists nif text check (nif ~ '^[0-9]{9}$');
alter table public.colaboradores add column if not exists notas text;
update public.colaboradores set empresa_id = (select id from public.empresas where e_propria) where empresa_id is null;

-- Sem empresa indicada fica na empresa própria (scripts de importação e inserções antigas).
create or replace function public.colaborador_empresa_omissao() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.empresa_id is null then
    select id into new.empresa_id from public.empresas where e_propria;
  end if;
  return new;
end $$;
drop trigger if exists colaborador_empresa_omissao on public.colaboradores;
create trigger colaborador_empresa_omissao before insert on public.colaboradores
  for each row execute function public.colaborador_empresa_omissao();
alter table public.colaboradores alter column empresa_id set not null;
create index if not exists colaboradores_empresa on public.colaboradores (empresa_id);

do $$
begin
  if to_regclass('public.trabalhadores') is not null then
    insert into public.colaboradores (id, nome, empresa_id, nif, categoria, custo_hora, ativo, notas, perfil_codigo)
    select id, nome, empresa_id, nif, categoria, custo_hora, ativo, notas, 'COLABORADOR' from public.trabalhadores
    on conflict (id) do nothing;
  end if;
end $$;

-- ---------- Obra → trabalhadores ----------
create table if not exists public.obra_trabalhadores (
  obra_id uuid not null references public.obras(id) on delete cascade,
  colaborador_id uuid not null references public.colaboradores(id) on delete restrict,
  funcao text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  primary key (obra_id, colaborador_id)
);
create index if not exists obra_trabalhadores_colab on public.obra_trabalhadores (colaborador_id);

-- Só entra na obra quem é da empresa própria ou de um subempreiteiro já atribuído à obra.
create or replace function public.obra_trabalhador_valido() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (
    select 1 from public.colaboradores c join public.empresas e on e.id = c.empresa_id
     where c.id = new.colaborador_id
       and (e.e_propria or exists (select 1 from public.obra_empresas oe where oe.obra_id = new.obra_id and oe.empresa_id = c.empresa_id))
  ) then
    raise exception 'O subempreiteiro deste trabalhador não está atribuído à obra.';  -- P0001: a app mostra a mensagem
  end if;
  return new;
end $$;
drop trigger if exists obra_trabalhador_valido on public.obra_trabalhadores;
create trigger obra_trabalhador_valido before insert or update on public.obra_trabalhadores
  for each row execute function public.obra_trabalhador_valido();

-- Retirar um subempreiteiro da obra retira também os seus trabalhadores.
create or replace function public.obra_empresa_retirada() returns trigger
language plpgsql set search_path = public as $$
begin
  delete from public.obra_trabalhadores ot using public.colaboradores c
   where ot.obra_id = old.obra_id and c.id = ot.colaborador_id and c.empresa_id = old.empresa_id;
  return old;
end $$;
drop trigger if exists obra_empresa_retirada on public.obra_empresas;
create trigger obra_empresa_retirada after delete on public.obra_empresas
  for each row execute function public.obra_empresa_retirada();

-- ---------- Horas: só colaborador_id ----------
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'registos_horas' and column_name = 'trabalhador_id') then
    update public.registos_horas set colaborador_id = trabalhador_id where colaborador_id is null;
    drop index if exists public.registos_horas_unico;
    alter table public.registos_horas drop constraint if exists registos_horas_check;
    alter table public.registos_horas drop column trabalhador_id;
  end if;
end $$;
alter table public.registos_horas alter column colaborador_id set not null;
create unique index if not exists registos_horas_unico on public.registos_horas
  (data, colaborador_id, coalesce(obra_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------- Tipos de documento ----------
alter table public.tipos_documento drop constraint if exists tipos_documento_aplica_a_check;
update public.tipos_documento set aplica_a = 'subempreiteiro' where aplica_a = 'empresa';
update public.tipos_documento set aplica_a = 'trabalhador' where aplica_a = 'pessoa';
alter table public.tipos_documento add constraint tipos_documento_aplica_a_check
  check (aplica_a in ('obra', 'subempreiteiro', 'trabalhador'));
alter table public.tipos_documento add column if not exists dias_aviso int not null default 30 check (dias_aviso between 0 and 365);
alter table public.tipos_documento add column if not exists obrigatorio boolean not null default false;
update public.tipos_documento set obrigatorio = true
 where codigo in ('alvara', 'nd_financas', 'nd_seg_social', 'seguro_at', 'cartao_cidadao', 'ficha_aptidao') and not obrigatorio;

-- ---------- Documentos em três tabelas ----------
-- Os índices da tabela antiga têm os nomes das tabelas novas (documentos_obra…): saem primeiro.
do $$
declare i text;
begin
  foreach i in array array['documentos_obra', 'documentos_empresa', 'documentos_colab', 'documentos_trab', 'documentos_validade'] loop
    if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = i and c.relkind = 'i') then
      execute format('drop index public.%I', i);
    end if;
  end loop;
end $$;
create table if not exists public.documentos_obra (
  id uuid primary key default gen_random_uuid(),
  tipo_codigo text not null references public.tipos_documento(codigo) on update cascade,
  obra_id uuid not null references public.obras(id) on delete cascade,
  descricao text, link text check (link ~ '^https://'), nome_ficheiro text,
  data_emissao date, data_validade date, notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null
);
create table if not exists public.documentos_subempreiteiro (
  id uuid primary key default gen_random_uuid(),
  tipo_codigo text not null references public.tipos_documento(codigo) on update cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  descricao text, link text check (link ~ '^https://'), nome_ficheiro text,
  data_emissao date, data_validade date, notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null
);
create table if not exists public.documentos_trabalhador (
  id uuid primary key default gen_random_uuid(),
  tipo_codigo text not null references public.tipos_documento(codigo) on update cascade,
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  descricao text, link text check (link ~ '^https://'), nome_ficheiro text,
  data_emissao date, data_validade date, notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null
);
create index if not exists documentos_obra_obra on public.documentos_obra (obra_id);
create index if not exists documentos_sub_empresa on public.documentos_subempreiteiro (empresa_id);
create index if not exists documentos_trab_colab on public.documentos_trabalhador (colaborador_id);

do $$
begin
  if to_regclass('public.documentos') is not null then
    insert into public.documentos_obra (id, tipo_codigo, obra_id, descricao, link, nome_ficheiro, data_emissao, data_validade, notas, criado_em, criado_por)
    select id, tipo_codigo, obra_id, descricao, link, nome_ficheiro, data_emissao, data_validade, notas, criado_em, criado_por
      from public.documentos where obra_id is not null on conflict (id) do nothing;
    insert into public.documentos_subempreiteiro (id, tipo_codigo, empresa_id, descricao, link, nome_ficheiro, data_emissao, data_validade, notas, criado_em, criado_por)
    select id, tipo_codigo, empresa_id, descricao, link, nome_ficheiro, data_emissao, data_validade, notas, criado_em, criado_por
      from public.documentos where empresa_id is not null on conflict (id) do nothing;
    insert into public.documentos_trabalhador (id, tipo_codigo, colaborador_id, descricao, link, nome_ficheiro, data_emissao, data_validade, notas, criado_em, criado_por)
    select id, tipo_codigo, coalesce(colaborador_id, trabalhador_id), descricao, link, nome_ficheiro, data_emissao, data_validade, notas, criado_em, criado_por
      from public.documentos where colaborador_id is not null or trabalhador_id is not null on conflict (id) do nothing;
    drop table public.documentos;
  end if;
end $$;
drop table if exists public.trabalhadores;

-- Leitura conjunta das três tabelas (listas, alertas de validade, dashboard).
create or replace view public.documentos_todos with (security_invoker = true) as
  select d.id, d.tipo_codigo, 'obra'::text as entidade, d.obra_id as entidade_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por from public.documentos_obra d
  union all
  select d.id, d.tipo_codigo, 'subempreiteiro', d.empresa_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por from public.documentos_subempreiteiro d
  union all
  select d.id, d.tipo_codigo, 'trabalhador', d.colaborador_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por from public.documentos_trabalhador d;

-- ---------- Acesso da app ----------
grant select, insert, update, delete on public.obra_trabalhadores, public.documentos_obra,
  public.documentos_subempreiteiro, public.documentos_trabalhador to h2p360_app;
grant select on public.documentos_todos to h2p360_app;
grant insert, update on public.tipos_documento to h2p360_app;
do $$
declare t text;
begin
  foreach t in array array['obra_trabalhadores', 'documentos_obra', 'documentos_subempreiteiro', 'documentos_trabalhador'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
      execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
    end if;
  end loop;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tipos_documento' and policyname = 'app_alterar') then
    create policy app_alterar on public.tipos_documento for insert to h2p360_app with check (true);
    create policy app_atualizar on public.tipos_documento for update to h2p360_app using (true) with check (true);
  end if;
end $$;

-- ---------- Menus ----------
update public.menu_itens set rotulo = 'Trabalhadores', atualizado_em = now()
 where pagina = 'colaboradores' and rotulo = 'Colaboradores';
insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
select 'backoffice', 'Tipos de documento', 'tipos-documento', 'qas', 60,
       coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                  where exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo and x.modulo = 'qas' and x.acao = 'gerir' and x.ambito = 'todos')), '{ADMIN}')
 where exists (select 1 from public.menu_areas where codigo = 'backoffice')
   and not exists (select 1 from public.menu_itens where pagina = 'tipos-documento');
