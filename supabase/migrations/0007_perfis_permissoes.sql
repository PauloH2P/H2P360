-- H2P360 · Níveis de acesso: 4 perfis, permissões por módulo/ação e 2 âmbitos.
-- Desenho aprovado pelo Paulo em 2026-12-19 (documento "H2P360 · Níveis de acesso").
-- Só tipos portáveis (texto curto, uuid, datas): o mesmo desenho passa para SQL Server.
-- Aditiva: o campo antigo colaboradores.perfil (admin/colaborador) fica, mantido em sincronia pela app,
-- até a versão antiga deixar de correr e a 0006 estar aplicada.

create table if not exists public.perfis (
  codigo text primary key check (codigo ~ '^[A-Z_]{2,40}$'),
  nome text not null,
  descricao text,
  ordem integer not null default 0
);

-- Uma linha = "este perfil pode fazer AÇÃO no MÓDULO, com este ÂMBITO".
-- ambito: proprio = só registos criados por si ou atribuídos a si; todos = todos os registos.
create table if not exists public.permissoes (
  perfil_codigo text not null references public.perfis(codigo) on delete cascade,
  modulo text not null check (modulo ~ '^[a-z_]{2,30}$'),
  acao text not null check (acao in ('ver', 'criar', 'editar', 'aprovar', 'anular', 'exportar', 'gerir')),
  ambito text not null check (ambito in ('proprio', 'todos')),
  primary key (perfil_codigo, modulo, acao)
);

insert into public.perfis (codigo, nome, descricao, ordem) values
  ('ADMIN', 'Administrador', 'Tudo, incluindo utilizadores, perfis e registo de segurança', 1),
  ('PRODUCAO', 'Produção', 'Direção, diretores de obra, comercial, compras, escritório: todos os módulos e registos', 2),
  ('ENCARREGADO', 'Encarregado', 'O que lhe está atribuído e onde estão os equipamentos. Sem preços', 3),
  ('COLABORADOR', 'Colaborador', 'Só o que é seu: ferramentas, viatura, requisições, EPI, formações', 4)
on conflict (codigo) do update set nome = excluded.nome, descricao = excluded.descricao, ordem = excluded.ordem;

-- Matriz. Níveis: V = ver · E = ver, criar, editar · A = E + aprovar · G = todas as ações.
-- Âmbitos: P = proprio · T = todos.
delete from public.permissoes where perfil_codigo in ('ADMIN', 'PRODUCAO', 'ENCARREGADO', 'COLABORADOR');
with matriz (perfil, modulo, nivel, ambito) as (values
  -- ADMIN: tudo
  ('ADMIN', 'obras', 'G', 'todos'), ('ADMIN', 'comercial', 'G', 'todos'), ('ADMIN', 'mapas', 'G', 'todos'),
  ('ADMIN', 'requisicoes', 'G', 'todos'), ('ADMIN', 'encomendas', 'G', 'todos'), ('ADMIN', 'autos', 'G', 'todos'),
  ('ADMIN', 'custos', 'G', 'todos'), ('ADMIN', 'equipamentos', 'G', 'todos'), ('ADMIN', 'frota', 'G', 'todos'),
  ('ADMIN', 'qas', 'G', 'todos'), ('ADMIN', 'utilizadores', 'G', 'todos'), ('ADMIN', 'seguranca', 'V', 'todos'),
  -- PRODUÇÃO: todos os módulos de trabalho; não gere utilizadores nem vê o registo de segurança
  ('PRODUCAO', 'obras', 'G', 'todos'), ('PRODUCAO', 'comercial', 'G', 'todos'), ('PRODUCAO', 'mapas', 'G', 'todos'),
  ('PRODUCAO', 'requisicoes', 'G', 'todos'), ('PRODUCAO', 'encomendas', 'G', 'todos'), ('PRODUCAO', 'autos', 'G', 'todos'),
  ('PRODUCAO', 'custos', 'G', 'todos'), ('PRODUCAO', 'equipamentos', 'G', 'todos'), ('PRODUCAO', 'frota', 'G', 'todos'),
  ('PRODUCAO', 'qas', 'G', 'todos'),
  -- ENCARREGADO
  ('ENCARREGADO', 'obras', 'V', 'proprio'), ('ENCARREGADO', 'requisicoes', 'E', 'proprio'),
  ('ENCARREGADO', 'encomendas', 'V', 'proprio'), ('ENCARREGADO', 'equipamentos', 'E', 'proprio'),
  ('ENCARREGADO', 'frota', 'E', 'proprio'), ('ENCARREGADO', 'qas', 'E', 'proprio'),
  -- COLABORADOR
  ('COLABORADOR', 'requisicoes', 'E', 'proprio'), ('COLABORADOR', 'equipamentos', 'E', 'proprio'),
  ('COLABORADOR', 'frota', 'E', 'proprio'), ('COLABORADOR', 'qas', 'E', 'proprio')
), acoes (nivel, acao) as (values
  ('V', 'ver'),
  ('E', 'ver'), ('E', 'criar'), ('E', 'editar'),
  ('A', 'ver'), ('A', 'criar'), ('A', 'editar'), ('A', 'aprovar'),
  ('G', 'ver'), ('G', 'criar'), ('G', 'editar'), ('G', 'aprovar'), ('G', 'anular'), ('G', 'exportar'), ('G', 'gerir')
)
insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select m.perfil, m.modulo, a.acao, m.ambito from matriz m join acoes a on a.nivel = m.nivel;

-- Encarregado: além do que tem consigo (E·P), vê onde estão todos os equipamentos (V·T).
update public.permissoes set ambito = 'todos'
 where perfil_codigo = 'ENCARREGADO' and modulo = 'equipamentos' and acao = 'ver';

-- Perfil de cada colaborador. Os admin atuais passam a ADMIN; os restantes a COLABORADOR.
alter table public.colaboradores add column if not exists perfil_codigo text references public.perfis(codigo);
update public.colaboradores
   set perfil_codigo = case when perfil::text = 'admin' then 'ADMIN' else 'COLABORADOR' end
 where perfil_codigo is null;
alter table public.colaboradores alter column perfil_codigo set default 'COLABORADOR';
alter table public.colaboradores alter column perfil_codigo set not null;
create index if not exists colaboradores_perfil on public.colaboradores (perfil_codigo);

-- Acesso: o papel da app lê os perfis e permissões; só um administrador de BD os altera.
grant select on public.perfis, public.permissoes to h2p360_app;
revoke insert, update, delete on public.perfis, public.permissoes from h2p360_app;
alter table public.perfis enable row level security;
alter table public.permissoes enable row level security;
do $$
declare t text;
begin
  foreach t in array array['perfis', 'permissoes'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_ler') then
      execute format('create policy app_ler on public.%I for select to h2p360_app using (true)', t);
    end if;
  end loop;
end $$;
