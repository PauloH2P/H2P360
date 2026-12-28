-- Níveis de acesso por página e por tipo de documento (BACKOFFICE > Níveis de Acesso).
-- Aditiva: as linhas antigas (encomendas, requisicoes…) ficam, para a versão anterior da app continuar a funcionar até à publicação.
-- Cada página nova começa com o que o perfil já podia fazer: ninguém ganha nem perde acesso.

-- 1) Páginas que deixam de partilhar o módulo. As ações só passam se o perfil já abria a página (ação de abertura com âmbito "todos").
insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select o.perfil_codigo, v.novo, v.nova_acao, o.ambito
  from (values
    -- módulo novo, ação nova, módulo antigo, ação antiga, ação antiga que abre a página
    ('propostas', 'ver', 'comercial', 'ver', 'ver'), ('propostas', 'criar', 'comercial', 'criar', 'ver'), ('propostas', 'editar', 'comercial', 'editar', 'ver'),
    ('clientes', 'ver', 'empresas', 'ver', 'ver'), ('clientes', 'criar', 'empresas', 'criar', 'ver'), ('clientes', 'editar', 'empresas', 'editar', 'ver'),
    ('fornecedores', 'ver', 'encomendas', 'ver', 'ver'), ('fornecedores', 'criar', 'encomendas', 'criar', 'ver'), ('fornecedores', 'editar', 'encomendas', 'editar', 'ver'),
    ('moradas', 'ver', 'encomendas', 'ver', 'ver'), ('moradas', 'criar', 'encomendas', 'criar', 'ver'), ('moradas', 'editar', 'encomendas', 'editar', 'ver'),
    ('artigos', 'ver', 'encomendas', 'ver', 'ver'), ('artigos', 'criar', 'encomendas', 'criar', 'ver'), ('artigos', 'editar', 'encomendas', 'editar', 'ver'),
    ('familias', 'ver', 'encomendas', 'ver', 'ver'), ('familias', 'editar', 'encomendas', 'editar', 'ver'),
    ('unidades_medida', 'gerir', 'encomendas', 'editar', 'editar'),
    ('conf_documentos', 'gerir', 'encomendas', 'gerir', 'gerir'), ('emails_padrao', 'gerir', 'encomendas', 'gerir', 'gerir'), ('series', 'gerir', 'encomendas', 'gerir', 'gerir'),
    ('distribuicao', 'ver', 'obras', 'ver', 'ver'), ('distribuicao', 'editar', 'obras', 'editar', 'ver'),
    ('compras', 'ver', 'mapas', 'ver', 'ver'), ('analise', 'ver', 'custos', 'ver', 'ver'),
    ('fatores_horas', 'gerir', 'custos', 'gerir', 'gerir'), ('tipos_documento', 'gerir', 'qas', 'gerir', 'gerir'),
    ('trabalhadores', 'ver', 'utilizadores', 'ver', 'ver'), ('trabalhadores', 'gerir', 'utilizadores', 'gerir', 'ver'),
    ('menus', 'gerir', 'utilizadores', 'gerir', 'gerir'), ('niveis', 'gerir', 'utilizadores', 'gerir', 'gerir'), ('configuracoes', 'gerir', 'utilizadores', 'gerir', 'gerir')
  ) v(novo, nova_acao, antigo, acao, abre)
  join public.permissoes o on o.modulo = v.antigo and o.acao = v.acao
  join public.permissoes a on a.perfil_codigo = o.perfil_codigo and a.modulo = v.antigo and a.acao = v.abre and a.ambito = 'todos'
 where o.ambito = 'todos' or (v.novo = 'distribuicao' and v.nova_acao = 'editar')
on conflict do nothing;
-- Importar o histórico em Compras: quem geria utilizadores e já via a página.
insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select u.perfil_codigo, 'compras', 'gerir', 'todos' from public.permissoes u
  join public.permissoes c on c.perfil_codigo = u.perfil_codigo and c.modulo = 'compras' and c.acao = 'ver'
 where u.modulo = 'utilizadores' and u.acao = 'gerir' and u.ambito = 'todos'
on conflict do nothing;

-- 2) Documentos: por perfil e tipo, se está ativo e o que pode fazer. O ADMIN não tem linhas (pode tudo).
create table if not exists public.permissoes_documentos (
  perfil_codigo text not null references public.perfis(codigo) on delete cascade,
  conf_documento_id uuid not null references public.conf_documentos(id) on delete cascade,
  ativo boolean not null default false,
  ver text check (ver in ('proprio', 'todos')),
  criar text check (criar in ('proprio', 'todos')),
  editar text check (editar in ('proprio', 'todos')),
  anular text check (anular in ('proprio', 'todos')),
  exportar text check (exportar in ('proprio', 'todos')),
  primary key (perfil_codigo, conf_documento_id),
  check (not ativo or ver is not null)
);
create index if not exists permissoes_documentos_tipo on public.permissoes_documentos (conf_documento_id);
-- As requisições seguiam o módulo Requisições; os outros tipos, Encomendas. Exportar era só de Encomendas.
insert into public.permissoes_documentos (perfil_codigo, conf_documento_id, ativo, ver, criar, editar, anular, exportar)
select p.codigo, c.id, x.ver is not null, x.ver, x.criar, x.editar, x.anular, x.exportar
  from public.perfis p cross join public.conf_documentos c
 cross join lateral (
   select max(m.ambito) filter (where m.acao = 'ver' and m.modulo = k.modulo) as ver,
          max(m.ambito) filter (where m.acao = 'criar' and m.modulo = k.modulo) as criar,
          max(m.ambito) filter (where m.acao = 'editar' and m.modulo = k.modulo) as editar,
          max(m.ambito) filter (where m.acao = 'anular' and m.modulo = k.modulo) as anular,
          max(m.ambito) filter (where m.acao = 'exportar' and m.modulo = 'encomendas') as exportar
     from (select case when c.natureza = 'requisicao' then 'requisicoes' else 'encomendas' end as modulo) k
     left join public.permissoes m on m.perfil_codigo = p.codigo) x
 where p.codigo <> 'ADMIN'
on conflict do nothing;

alter table public.permissoes_documentos enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select, insert, update, delete on public.permissoes_documentos to h2p360_app;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'permissoes_documentos' and policyname = 'app_ler') then
      create policy app_ler on public.permissoes_documentos for select to h2p360_app using (true);
      create policy app_alterar on public.permissoes_documentos for all to h2p360_app using (perfil_codigo <> 'ADMIN') with check (perfil_codigo <> 'ADMIN');
    end if;
  end if;
end $$;
