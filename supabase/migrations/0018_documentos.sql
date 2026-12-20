-- H2P360 · Motor de documentos (secções 1, 7 e 8 do ficheiro H2P360_modulos_tabelas.md).
-- Séries, tipos de documento (conf_documentos), documentos com linhas e ligações entre linhas
-- (origem → destino: quantidade satisfeita e pendente). Requisições, pedidos de cotação, encomendas,
-- guias de receção e faturas de fornecedor passam a ser tipos de documento.
-- Substitui as tabelas de encomendas da 0013 (vazias em produção a 2026-12-20, decisão do Paulo).
-- SQL standard para o servidor próprio.

-- ---------- Séries ----------
create table if not exists public.series (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(btrim(nome)) between 1 and 20),
  data_inicio date,
  data_fim date,
  ativo boolean not null default true,
  check (data_inicio is null or data_fim is null or data_fim >= data_inicio)
);
insert into public.series (nome, data_inicio, data_fim) values ('2026', '2026-01-01', '2026-12-31'), ('2027', '2027-01-01', '2027-12-31')
on conflict (nome) do nothing;

-- ---------- Tipos de documento ----------
-- natureza: o papel do documento no circuito de compras (decide os custos da obra):
--   requisicao (pedido da obra) · cotacao (pedido de cotação) · encomenda (custo comprometido)
--   guia (material recebido; atualiza o último preço de custo) · fatura (faturado pelo fornecedor) · outro
create table if not exists public.conf_documentos (
  id uuid primary key default gen_random_uuid(),
  codigo text unique check (codigo is null or codigo ~ '^[A-Z0-9]{1,10}$'),
  nome text not null check (length(btrim(nome)) between 2 and 80),
  tipo_entidade text not null check (tipo_entidade in ('interno', 'clientes', 'fornecedores')),
  natureza text not null default 'outro' check (natureza in ('requisicao', 'cotacao', 'encomenda', 'guia', 'fatura', 'outro')),
  movimenta_stock boolean not null default false,
  permite_template boolean not null default false,
  obriga_morada_descarga boolean not null default false,
  ativo boolean not null default true,
  ordem int not null default 0
);
insert into public.conf_documentos (codigo, nome, tipo_entidade, natureza, movimenta_stock, ordem) values
  ('REQ', 'Requisição de material', 'interno', 'requisicao', false, 10),
  ('PC', 'Pedido de cotação', 'fornecedores', 'cotacao', false, 20),
  ('ENC', 'Nota de encomenda', 'fornecedores', 'encomenda', false, 30),
  ('GR', 'Guia de receção', 'fornecedores', 'guia', true, 40),
  ('FF', 'Fatura de fornecedor', 'fornecedores', 'fatura', false, 50)
on conflict (codigo) do nothing;

create table if not exists public.conf_documentos_series (
  conf_documento_id uuid not null references public.conf_documentos(id) on delete cascade,
  serie_id uuid not null references public.series(id) on delete cascade,
  primary key (conf_documento_id, serie_id)
);
insert into public.conf_documentos_series (conf_documento_id, serie_id)
select c.id, s.id from public.conf_documentos c cross join public.series s
on conflict do nothing;

-- ---------- Documentos ----------
create table if not exists public.documentos (
  id uuid primary key default gen_random_uuid(),
  tipo_documento_id uuid not null references public.conf_documentos(id) on delete restrict,
  serie_id uuid not null references public.series(id) on delete restrict,
  numero int not null check (numero > 0),
  data date not null default current_date,
  cliente_id uuid references public.empresas(id) on delete restrict,
  fornecedor_id uuid references public.fornecedores(id) on delete restrict,
  obra_id uuid not null references public.obras(id) on delete restrict,
  morada_descarga_id uuid references public.moradas_carga_descarga(id) on delete restrict,
  responsavel_id uuid references public.colaboradores(id) on delete set null,
  observacoes text,
  estado text not null default 'aberto' check (estado in ('aberto', 'fechado', 'anulado')),
  fechado_em timestamptz,
  criado_por uuid references public.colaboradores(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tipo_documento_id, serie_id, numero),
  check (cliente_id is null or fornecedor_id is null)
);
create index if not exists documentos_obra on public.documentos (obra_id);
create index if not exists documentos_fornecedor on public.documentos (fornecedor_id);
create index if not exists documentos_tipo_data on public.documentos (tipo_documento_id, data desc);

create table if not exists public.documentos_linhas (
  id uuid primary key default gen_random_uuid(),
  documento_id uuid not null references public.documentos(id) on delete cascade,
  ordem int not null default 0,
  artigo_id uuid references public.artigos(id) on delete set null,
  referencia text check (referencia is null or length(referencia) <= 50),
  designacao text not null check (length(btrim(designacao)) between 1 and 500),
  quantidade numeric(14,3) not null default 0 check (quantidade >= 0),
  unidade text not null default 'un' references public.unidades_medida(codigo) on update cascade on delete restrict,
  preco_unitario numeric(14,4) not null default 0 check (preco_unitario >= 0),
  desconto_pct numeric(5,2) not null default 0 check (desconto_pct between 0 and 100),
  iva_pct numeric(5,2) not null default 23 check (iva_pct between 0 and 100),
  total_liquido numeric(14,2) generated always as (round(quantidade * preco_unitario * (1 - desconto_pct / 100), 2)) stored
);
create index if not exists documentos_linhas_doc on public.documentos_linhas (documento_id, ordem);
create index if not exists documentos_linhas_artigo on public.documentos_linhas (artigo_id);

-- Ligação origem → destino entre linhas (ex.: linha da encomenda → linha da guia que a recebeu).
create table if not exists public.documentos_linhas_ligacoes (
  linha_origem_id uuid not null references public.documentos_linhas(id) on delete cascade,
  linha_destino_id uuid not null references public.documentos_linhas(id) on delete cascade,
  quantidade numeric(14,3) not null check (quantidade > 0),
  primary key (linha_origem_id, linha_destino_id),
  check (linha_origem_id <> linha_destino_id)
);
create index if not exists documentos_ligacoes_destino on public.documentos_linhas_ligacoes (linha_destino_id);

-- Satisfeita = soma do que foi levado para documentos de destino não anulados.
create or replace view public.documentos_linhas_estado as
select l.id as linha_id, l.documento_id,
       coalesce((select sum(g.quantidade) from public.documentos_linhas_ligacoes g
                   join public.documentos_linhas ld on ld.id = g.linha_destino_id
                   join public.documentos dd on dd.id = ld.documento_id
                  where g.linha_origem_id = l.id and dd.estado <> 'anulado'), 0)::numeric(14,3) as qtd_satisfeita
  from public.documentos_linhas l;

create or replace view public.documentos_totais as
select d.id as documento_id,
       coalesce(sum(l.total_liquido), 0)::numeric(14,2) as total_liquido,
       coalesce(sum(round(l.total_liquido * l.iva_pct / 100, 2)), 0)::numeric(14,2) as total_iva,
       count(l.id)::int as n_linhas
  from public.documentos d left join public.documentos_linhas l on l.documento_id = d.id
 group by d.id;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_documentos_updated') then
    create trigger trg_documentos_updated before update on public.documentos for each row execute function public.set_updated_at();
  end if;
end $$;

-- ---------- Sai o circuito antigo de encomendas (0013), vazio em produção ----------
drop view if exists public.encomendas_totais;
drop table if exists public.faturas_fornecedor;
drop table if exists public.guia_linhas;
drop table if exists public.guias_entrada;
drop table if exists public.encomenda_linhas;
drop table if exists public.encomendas;

-- ---------- Acesso ----------
do $$ declare t text; begin
  foreach t in array array['series', 'conf_documentos', 'conf_documentos_series', 'documentos', 'documentos_linhas', 'documentos_linhas_ligacoes'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select, insert, update, delete on public.series, public.conf_documentos, public.conf_documentos_series,
      public.documentos, public.documentos_linhas, public.documentos_linhas_ligacoes to h2p360_app;
    grant select on public.documentos_linhas_estado, public.documentos_totais to h2p360_app;
    foreach t in array array['series', 'conf_documentos', 'conf_documentos_series', 'documentos', 'documentos_linhas', 'documentos_linhas_ligacoes'] loop
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_tudo') then
        execute format('create policy app_tudo on public.%I for all to h2p360_app using (true) with check (true)', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------- Menus ----------
-- "Encomendas" passa a "Documentos"; "Requisições" (em breve) abre a lista de requisições.
update public.menu_itens set pagina = 'documentos-emitidos', rotulo = 'Documentos', atualizado_em = now() where pagina = 'encomendas';
update public.menu_itens set pagina = 'requisicoes', atualizado_em = now() where pagina is null and modulo = 'requisicoes' and rotulo = 'Requisições';
insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
select v.area, v.rotulo, v.pagina, v.modulo, v.ordem,
       coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                  where exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo
                                   and x.modulo = v.modulo and x.acao = v.acao and x.ambito = 'todos')), '{ADMIN}')
  from (values ('backoffice', 'Conf. Documentos', 'conf-documentos', 'encomendas', 'gerir', 72),
               ('backoffice', 'Séries', 'series', 'encomendas', 'gerir', 74)) as v(area, rotulo, pagina, modulo, acao, ordem)
 where exists (select 1 from public.menu_areas where codigo = v.area)
   and not exists (select 1 from public.menu_itens where pagina = v.pagina);
