-- QAS (pedido do Paulo, 2026-12-28): documentos ativos/inativos, férias e formações dos trabalhadores.
-- Só acrescenta: a versão anterior da app continua a funcionar.

-- ---------- Documentos ativos e inativos ----------
-- Ao juntar um documento de um tipo que já existe, o antigo passa a inativo: fica no histórico, mas sai dos alertas e das contagens.
alter table public.documentos_obra add column if not exists ativo boolean not null default true;
alter table public.documentos_subempreiteiro add column if not exists ativo boolean not null default true;
alter table public.documentos_trabalhador add column if not exists ativo boolean not null default true;

-- A identificação da ficha conta como documento, menos quando já há um documento ativo do mesmo tipo com a mesma validade ou posterior.
create or replace view public.documentos_todos with (security_invoker = true) as
  select d.id, d.tipo_codigo, 'obra'::text as entidade, d.obra_id as entidade_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por, 'documento'::text as origem, d.ativo from public.documentos_obra d
  union all
  select d.id, d.tipo_codigo, 'subempreiteiro', d.empresa_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por, 'documento', d.ativo from public.documentos_subempreiteiro d
  union all
  select d.id, d.tipo_codigo, 'trabalhador', d.colaborador_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por, 'documento', d.ativo from public.documentos_trabalhador d
  union all
  select md5(c.id::text || f.tipo)::uuid, f.tipo, 'trabalhador', c.id, 'N.º ' || f.numero, null, null,
         null, f.validade, null, c.created_at, null, 'ficha',
         not exists (select 1 from public.documentos_trabalhador d where d.colaborador_id = c.id and d.tipo_codigo = f.tipo and d.ativo
                        and (f.validade is null or d.data_validade is null or d.data_validade >= f.validade))
    from public.colaboradores c
   cross join lateral (values ('cartao_cidadao', c.cc_numero, c.cc_validade),
                              ('passaporte', c.passaporte_numero, c.passaporte_validade),
                              ('titulo_residencia', c.tr_numero, c.tr_validade)) as f(tipo, numero, validade)
   where f.numero is not null and c.ativo;

-- ---------- Férias ----------
create table if not exists public.ferias (
  id uuid primary key default gen_random_uuid(),
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  data_inicio date not null,
  data_fim date not null,
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (data_fim >= data_inicio)
);
create index if not exists ferias_colab on public.ferias (colaborador_id, data_inicio);
create index if not exists ferias_datas on public.ferias (data_inicio, data_fim);

-- ---------- Formações ----------
create table if not exists public.formacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  data_inicio date not null,
  data_fim date not null,
  horas numeric(6,2) not null check (horas > 0),
  formador text not null,
  certificado boolean not null default false,
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (data_fim >= data_inicio)
);
create index if not exists formacoes_data on public.formacoes (data_inicio);
create table if not exists public.formacao_trabalhadores (
  formacao_id uuid not null references public.formacoes(id) on delete cascade,
  colaborador_id uuid not null references public.colaboradores(id) on delete restrict,
  primary key (formacao_id, colaborador_id)
);
create index if not exists formacao_trabalhadores_colab on public.formacao_trabalhadores (colaborador_id);

-- ---------- Acesso da app ----------
do $$
declare t text;
begin
  foreach t in array array['ferias', 'formacoes', 'formacao_trabalhadores'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
      execute format('grant select, insert, update, delete on public.%I to h2p360_app', t);
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
        execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
      end if;
    end if;
  end loop;
end $$;

-- ---------- Permissões ----------
-- Uma permissão por página: as duas começam com o que o perfil já pode em Documentação e Registos, só para quem vê todos.
insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select q.perfil_codigo, n.modulo, q.acao, 'todos'
  from public.permissoes q
 cross join (values ('ferias'), ('formacoes')) n(modulo)
 where q.modulo = 'qas' and q.acao in ('ver', 'criar', 'editar') and q.ambito = 'todos'
   and exists (select 1 from public.permissoes v where v.perfil_codigo = q.perfil_codigo and v.modulo = 'qas' and v.acao = 'ver' and v.ambito = 'todos')
on conflict do nothing;

-- ---------- Submenus ----------
-- "Formações" já existia escondido e sem página: aproveita-se, em vez de ficar repetido.
update public.menu_itens set pagina = 'formacoes'
 where id = (select id from public.menu_itens where area_codigo = 'qas' and lower(rotulo) = 'formações' and pagina is null order by ordem limit 1)
   and not exists (select 1 from public.menu_itens where pagina = 'formacoes');
do $$ declare r record; quem text[]; begin
  select coalesce(array_agg(p.codigo order by p.ordem), '{ADMIN}') into quem from public.perfis p
   where p.codigo = 'ADMIN' or exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo and x.modulo = 'qas' and x.acao = 'ver' and x.ambito = 'todos');
  for r in select * from (values ('Férias', 'ferias', 50), ('Formações', 'formacoes', 60)) as v(rotulo, pagina, ordem) loop
    update public.menu_itens set area_codigo = 'qas', rotulo = r.rotulo, modulo = r.pagina, ordem = r.ordem, visivel = true, perfis = quem, atualizado_em = now()
     where pagina = r.pagina;
    if not found then
      insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis) values ('qas', r.rotulo, r.pagina, r.pagina, r.ordem, quem);
    end if;
  end loop;
end $$;
