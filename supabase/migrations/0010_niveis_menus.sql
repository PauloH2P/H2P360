-- Níveis de acesso editáveis na app (BACKOFFICE > Níveis de acesso) e "Quem vê" dos menus por perfil.
-- Aditiva: não apaga dados.

-- 1) Menus: cada submenu passa a ter a lista de perfis que o vê.
alter table public.menu_itens add column if not exists perfis text[];
-- Começa igual ao que cada perfil já via: os perfis com permissão de ver o módulo do item.
update public.menu_itens m
   set perfis = coalesce((select array_agg(p.codigo order by p.ordem) from public.perfis p
                           where exists (select 1 from public.permissoes x where x.perfil_codigo = p.codigo and x.modulo = m.modulo and x.acao = 'ver')), '{}')
 where m.perfis is null;
alter table public.menu_itens alter column perfis set default '{ADMIN}';
alter table public.menu_itens alter column perfis set not null;

-- Submenu da página nova, só para o ADMIN.
insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
select 'backoffice', 'Níveis de acesso', 'niveis', 'utilizadores', 25, '{ADMIN}'
 where exists (select 1 from public.menu_areas where codigo = 'backoffice')
   and not exists (select 1 from public.menu_itens where pagina = 'niveis');

-- 2) A app passa a poder alterar as permissões (só a página do administrador o faz, verificado no servidor;
--    o perfil ADMIN não é alterável na app).
grant insert, update, delete on public.permissoes to h2p360_app;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'permissoes' and policyname = 'app_alterar') then
    create policy app_alterar on public.permissoes for all to h2p360_app using (perfil_codigo <> 'ADMIN') with check (perfil_codigo <> 'ADMIN');
  end if;
end $$;

-- 3) Nome do perfil ADMIN (pedido do Paulo, 2026-12-20).
update public.perfis set nome = 'ADMIN' where codigo = 'ADMIN';
