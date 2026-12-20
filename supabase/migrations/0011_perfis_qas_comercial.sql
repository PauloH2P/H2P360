-- Dois perfis novos, QAS e COMERCIAL (pedido do Paulo, 2026-12-20).
-- Por agora têm as mesmas permissões e os mesmos menus que a PRODUÇÃO; ajustam-se depois em
-- BACKOFFICE > Níveis de acesso e em Menus («Quem vê»).

insert into public.perfis (codigo, nome, descricao, ordem) values
  ('COMERCIAL', 'Comercial', 'Área comercial. Por agora com as mesmas permissões que a Produção', 3),
  ('QAS', 'QAS', 'Qualidade, ambiente e segurança. Por agora com as mesmas permissões que a Produção', 4)
on conflict (codigo) do nothing;

-- Ordem na app: ADMIN, Produção, Comercial, QAS, Encarregado, Colaborador.
update public.perfis set ordem = 5 where codigo = 'ENCARREGADO';
update public.perfis set ordem = 6 where codigo = 'COLABORADOR';

-- Permissões: cópia das atuais da Produção (incluindo alterações feitas na app).
insert into public.permissoes (perfil_codigo, modulo, acao, ambito)
select novo.codigo, p.modulo, p.acao, p.ambito
  from public.permissoes p cross join (values ('COMERCIAL'), ('QAS')) as novo(codigo)
 where p.perfil_codigo = 'PRODUCAO'
on conflict (perfil_codigo, modulo, acao) do nothing;

-- Menus: quem vê o que a Produção vê passa a incluir os dois perfis novos.
update public.menu_itens set perfis = perfis || array['COMERCIAL']
 where 'PRODUCAO' = any(perfis) and not ('COMERCIAL' = any(perfis));
update public.menu_itens set perfis = perfis || array['QAS']
 where 'PRODUCAO' = any(perfis) and not ('QAS' = any(perfis));
