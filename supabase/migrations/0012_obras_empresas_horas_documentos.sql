-- Nova versão das áreas da h2pwebapp (análise em docs/analise-webapp-atual.md):
-- obras com ficha de gestão, empresas (clientes, donos de obra, subempreiteiros) e os seus trabalhadores,
-- documentos com validade (obra, empresa, colaborador, trabalhador) e registos de horas com custo.
-- Dois módulos de permissões novos: "horas" e "empresas". Menus ligados às páginas novas.

-- ---------- Empresas ----------
create table if not exists public.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 2 and 200 and lower(btrim(nome)) <> 'null'),
  nif text check (nif ~ '^[0-9]{9}$'),
  morada text,
  codigo_postal text check (codigo_postal ~ '^[0-9]{4}-[0-9]{3}$'),
  localidade text,
  email text,
  telefone text,
  contacto text,                                   -- pessoa de contacto
  e_cliente boolean not null default false,
  e_dono_obra boolean not null default false,
  e_subempreiteiro boolean not null default false,
  alvara text,                                     -- n.º do alvará / certificado (subempreiteiros)
  custo_hora numeric(8,2) check (custo_hora >= 0), -- valor/hora por omissão dos trabalhadores
  ativa boolean not null default true,
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (e_cliente or e_dono_obra or e_subempreiteiro)
);
create unique index if not exists empresas_nif on public.empresas (nif) where nif is not null;
create unique index if not exists empresas_nome on public.empresas (lower(btrim(nome)));

-- Trabalhadores das empresas subcontratadas (não entram na plataforma).
create table if not exists public.trabalhadores (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 2 and 150),
  nif text check (nif ~ '^[0-9]{9}$'),
  categoria text,
  custo_hora numeric(8,2) check (custo_hora >= 0), -- sem valor: usa o da empresa
  ativo boolean not null default true,
  notas text,
  criado_em timestamptz not null default now()
);
create index if not exists trabalhadores_empresa on public.trabalhadores (empresa_id);

-- Custo/hora e categoria dos colaboradores da H2P (para o custo de mão de obra por obra).
alter table public.colaboradores add column if not exists custo_hora numeric(8,2) check (custo_hora >= 0);
alter table public.colaboradores add column if not exists categoria text;

-- ---------- Obras ----------
create table if not exists public.obras (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Z]{2}[0-9]{3,5}$'),   -- ex.: IE117
  nome text not null check (length(btrim(nome)) between 2 and 200),
  cliente_id uuid references public.empresas(id) on delete restrict,
  dono_obra_id uuid references public.empresas(id) on delete restrict,
  morada text,
  localidade text,
  diretor_obra_id uuid references public.colaboradores(id) on delete set null,
  encarregado_id uuid references public.colaboradores(id) on delete set null,
  estado text not null default 'em_curso'
    check (estado in ('em_preparacao', 'em_curso', 'suspensa', 'concluida', 'fechada')),
  data_adjudicacao date,
  data_inicio date,
  data_fim_prevista date,
  data_fecho date,
  valor_adjudicado numeric(14,2) check (valor_adjudicado >= 0),
  margem_prevista_pct numeric(5,2) check (margem_prevista_pct between -100 and 100),
  pasta_sharepoint text check (pasta_sharepoint ~ '^https://'),
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (estado <> 'fechada' or data_fecho is not null)
);
create index if not exists obras_estado on public.obras (estado);

-- Subempreiteiros em cada obra.
create table if not exists public.obra_empresas (
  obra_id uuid not null references public.obras(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete restrict,
  trabalhos text,                                  -- ex.: AVAC, eletricidade
  valor_contratado numeric(14,2) check (valor_contratado >= 0),
  criado_em timestamptz not null default now(),
  primary key (obra_id, empresa_id)
);

-- ---------- Documentos com validade ----------
create table if not exists public.tipos_documento (
  codigo text primary key check (codigo ~ '^[a-z][a-z0-9_]{1,40}$'),
  nome text not null,
  aplica_a text not null check (aplica_a in ('obra', 'empresa', 'pessoa')),  -- pessoa = colaborador ou trabalhador
  tem_validade boolean not null default true,
  ordem int not null default 0,
  ativo boolean not null default true
);

insert into public.tipos_documento (codigo, nome, aplica_a, tem_validade, ordem) values
  ('alvara', 'Alvará / certificado de empreiteiro', 'empresa', true, 10),
  ('nd_financas', 'Declaração de não dívida (Finanças)', 'empresa', true, 20),
  ('nd_seg_social', 'Declaração de não dívida (Segurança Social)', 'empresa', true, 30),
  ('seguro_at', 'Seguro de acidentes de trabalho', 'empresa', true, 40),
  ('seguro_rc', 'Seguro de responsabilidade civil', 'empresa', true, 50),
  ('certidao_permanente', 'Certidão permanente', 'empresa', true, 60),
  ('folha_ss', 'Folha de remunerações da Segurança Social', 'empresa', true, 70),
  ('outro_empresa', 'Outro documento da empresa', 'empresa', false, 99),
  ('cartao_cidadao', 'Cartão de cidadão / título de residência', 'pessoa', true, 10),
  ('ficha_aptidao', 'Ficha de aptidão médica', 'pessoa', true, 20),
  ('formacao_sst', 'Formação de segurança (SST)', 'pessoa', true, 30),
  ('ficha_epi', 'Ficha de entrega de EPI', 'pessoa', false, 40),
  ('certificado_profissional', 'Certificado / carteira profissional', 'pessoa', true, 50),
  ('outro_pessoa', 'Outro documento da pessoa', 'pessoa', false, 99),
  ('comunicacao_previa', 'Comunicação prévia de abertura de estaleiro', 'obra', false, 10),
  ('pss', 'Plano de segurança e saúde (PSS)', 'obra', false, 20),
  ('licenca', 'Licença / alvará de obra', 'obra', true, 30),
  ('seguro_obra', 'Seguro da obra', 'obra', true, 40),
  ('contrato', 'Contrato / adjudicação', 'obra', false, 50),
  ('outro_obra', 'Outro documento da obra', 'obra', false, 99)
on conflict (codigo) do nothing;

create table if not exists public.documentos (
  id uuid primary key default gen_random_uuid(),
  tipo_codigo text not null references public.tipos_documento(codigo),
  obra_id uuid references public.obras(id) on delete cascade,
  empresa_id uuid references public.empresas(id) on delete cascade,
  colaborador_id uuid references public.colaboradores(id) on delete cascade,
  trabalhador_id uuid references public.trabalhadores(id) on delete cascade,
  descricao text,
  link text check (link ~ '^https://'),            -- ficheiro no SharePoint/OneDrive
  nome_ficheiro text,                              -- nome original do ficheiro, em UTF-8
  data_emissao date,
  data_validade date,
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (num_nonnulls(obra_id, empresa_id, colaborador_id, trabalhador_id) = 1)
);
create index if not exists documentos_validade on public.documentos (data_validade) where data_validade is not null;
create index if not exists documentos_obra on public.documentos (obra_id) where obra_id is not null;
create index if not exists documentos_empresa on public.documentos (empresa_id) where empresa_id is not null;
create index if not exists documentos_colab on public.documentos (colaborador_id) where colaborador_id is not null;
create index if not exists documentos_trab on public.documentos (trabalhador_id) where trabalhador_id is not null;

-- ---------- Registos de horas ----------
create table if not exists public.registos_horas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  tipo text not null default 'obra' check (tipo in ('obra', 'ferias', 'falta', 'baixa', 'formacao', 'feriado')),
  obra_id uuid references public.obras(id) on delete restrict,
  colaborador_id uuid references public.colaboradores(id) on delete restrict,
  trabalhador_id uuid references public.trabalhadores(id) on delete restrict,
  -- dia útil, sábado e domingo × normal, extra e noturna (como na h2pwebapp)
  h_normal numeric(4,2) not null default 0, h_extra numeric(4,2) not null default 0, h_noturna numeric(4,2) not null default 0,
  h_sab numeric(4,2) not null default 0, h_sab_extra numeric(4,2) not null default 0, h_sab_noturna numeric(4,2) not null default 0,
  h_dom numeric(4,2) not null default 0, h_dom_extra numeric(4,2) not null default 0, h_dom_noturna numeric(4,2) not null default 0,
  estadia boolean not null default false,
  obs text,
  custo_hora numeric(8,2),                         -- valor/hora no momento do lançamento
  custo numeric(12,2),                             -- calculado pela app no lançamento
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  check (num_nonnulls(colaborador_id, trabalhador_id) = 1),
  check ((tipo = 'obra') = (obra_id is not null)),
  check (h_normal + h_extra + h_noturna + h_sab + h_sab_extra + h_sab_noturna + h_dom + h_dom_extra + h_dom_noturna <= 24),
  check (least(h_normal, h_extra, h_noturna, h_sab, h_sab_extra, h_sab_noturna, h_dom, h_dom_extra, h_dom_noturna) >= 0)
);
create unique index if not exists registos_horas_unico on public.registos_horas
  (data, coalesce(colaborador_id, trabalhador_id), coalesce(obra_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists registos_horas_obra on public.registos_horas (obra_id, data);
create index if not exists registos_horas_data on public.registos_horas (data);

-- Acréscimos de cada tipo de hora sobre o valor/hora (BACKOFFICE > Acréscimos das horas).
-- DECISÃO Paulo 2026-12-20: extra e noturna 1,38×; fim de semana 1,5×.
create table if not exists public.fatores_horas (
  campo text primary key check (campo in ('h_normal', 'h_extra', 'h_noturna', 'h_sab', 'h_sab_extra', 'h_sab_noturna', 'h_dom', 'h_dom_extra', 'h_dom_noturna')),
  fator numeric(4,2) not null check (fator between 0 and 5),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.colaboradores(id) on delete set null
);
insert into public.fatores_horas (campo, fator) values
  ('h_normal', 1), ('h_extra', 1.38), ('h_noturna', 1.38),
  ('h_sab', 1.5), ('h_sab_extra', 1.5), ('h_sab_noturna', 1.5),
  ('h_dom', 1.5), ('h_dom_extra', 1.5), ('h_dom_noturna', 1.5)
on conflict (campo) do nothing;

-- ---------- Acesso da app ----------
grant select, insert, update, delete on public.empresas, public.trabalhadores, public.obras, public.obra_empresas,
  public.documentos, public.registos_horas to h2p360_app;
grant select on public.tipos_documento to h2p360_app;
grant select, update on public.fatores_horas to h2p360_app;
do $$
declare t text;
begin
  foreach t in array array['empresas', 'trabalhadores', 'obras', 'obra_empresas', 'documentos', 'registos_horas'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
      execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
    end if;
  end loop;
  alter table public.fatores_horas enable row level security;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'fatores_horas' and policyname = 'app_tudo') then
    create policy app_tudo on public.fatores_horas for all to h2p360_app using (true) with check (true);
  end if;
  alter table public.tipos_documento enable row level security;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tipos_documento' and policyname = 'app_ler') then
    create policy app_ler on public.tipos_documento for select to h2p360_app using (true);
  end if;
end $$;

-- ---------- Permissões dos módulos novos ----------
-- horas: quem tem Obras a "todos" fica com Gerir; Encarregado lança (as que lança); Colaborador vê as suas.
-- empresas: quem tem Obras a "todos" fica com Gerir.
insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select p.perfil_codigo, m.modulo, a.acao, 'todos'
  from (select distinct perfil_codigo from public.permissoes where modulo = 'obras' and acao = 'gerir' and ambito = 'todos') p
 cross join (values ('horas'), ('empresas')) as m(modulo)
 cross join (values ('ver'), ('criar'), ('editar'), ('aprovar'), ('anular'), ('exportar'), ('gerir')) as a(acao)
on conflict (perfil_codigo, modulo, acao) do nothing;

insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select 'ENCARREGADO', 'horas', a.acao, 'proprio' from (values ('ver'), ('criar'), ('editar')) as a(acao)
 where exists (select 1 from public.perfis where codigo = 'ENCARREGADO')
on conflict (perfil_codigo, modulo, acao) do nothing;

insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select 'COLABORADOR', 'horas', 'ver', 'proprio'
 where exists (select 1 from public.perfis where codigo = 'COLABORADOR')
on conflict (perfil_codigo, modulo, acao) do nothing;

-- ---------- Menus ----------
-- Liga os submenus que já existiam às páginas novas e acrescenta os que faltam.
update public.menu_itens set pagina = 'obras', atualizado_em = now()
 where area_codigo = 'producao' and rotulo = 'Obras' and pagina is null
   and not exists (select 1 from public.menu_itens where pagina = 'obras');
update public.menu_itens set pagina = 'clientes', modulo = 'empresas', atualizado_em = now()
 where area_codigo = 'comercial' and rotulo = 'Clientes e donos de obra' and pagina is null
   and not exists (select 1 from public.menu_itens where pagina = 'clientes');
update public.menu_itens set pagina = 'documentos', atualizado_em = now()
 where area_codigo = 'qas' and rotulo = 'Documentos e registos' and pagina is null
   and not exists (select 1 from public.menu_itens where pagina = 'documentos');

insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
select v.area, v.rotulo, v.pagina, v.modulo, v.ordem,
       coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                  where exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo and x.modulo = v.modulo and x.acao = 'ver')), '{ADMIN}')
  from (values
    ('producao', 'Obras', 'obras', 'obras', 10),
    ('producao', 'Registo de horas', 'horas', 'horas', 15),
    ('producao', 'Subempreiteiros', 'subempreiteiros', 'empresas', 50),
    ('comercial', 'Clientes e donos de obra', 'clientes', 'empresas', 30),
    ('qas', 'Documentos e registos', 'documentos', 'qas', 30),
    ('backoffice', 'Acréscimos das horas', 'fatores-horas', 'custos', 35)
  ) as v(area, rotulo, pagina, modulo, ordem)
 where exists (select 1 from public.menu_areas a where a.codigo = v.area)
   and not exists (select 1 from public.menu_itens m where m.pagina = v.pagina);

-- "Quem vê" dos itens ligados: perfis com permissão de ver o módulo.
update public.menu_itens m
   set perfis = coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                           where exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo and x.modulo = m.modulo and x.acao = 'ver')), '{ADMIN}')
 where m.pagina in ('obras', 'horas', 'subempreiteiros', 'clientes');
-- Acréscimos das horas: quem gere custos com âmbito "todos".
update public.menu_itens m
   set perfis = coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                           where exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo and x.modulo = 'custos' and x.acao = 'gerir' and x.ambito = 'todos')), '{ADMIN}')
 where m.pagina = 'fatores-horas';
