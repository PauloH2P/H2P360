-- Dados de teste (BD local)
insert into colaboradores (id, nome, email, perfil) values
  ('11111111-1111-1111-1111-111111111111', 'Admin Teste', 'admin@teste.pt', 'admin'),
  ('22222222-2222-2222-2222-222222222222', 'Colab Teste', 'colab@teste.pt', 'colaborador'),
  ('33333333-3333-3333-3333-333333333333', 'Antigo Bcrypt', 'bcrypt@teste.pt', 'colaborador'),
  ('44444444-4444-4444-4444-444444444444', 'Outro Colab', 'outro@teste.pt', 'colaborador');
-- password "Password-antiga-1" em bcrypt (como vinha do Supabase Auth)
insert into contas (colaborador_id, password_hash) values
  ('33333333-3333-3333-3333-333333333333', '$2b$10$YDut82mgba/Fx10OSvN3puWqSHWpS6PdyLS8Emnl1xQlKy1HsXTgq');
insert into ferramentas (id, n_inventario, nome, marca, categoria, colaborador_id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'F001', 'Berbequim', 'BOSCH', 'ELETRICA', '22222222-2222-2222-2222-222222222222'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'F002', 'Rebarbadora', 'MAKITA', 'ELETRICA', '44444444-4444-4444-4444-444444444444');
insert into viaturas (id, matricula, marca, modelo, km_atual, colaborador_id) values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'AA-00-BB', 'Renault', 'Kangoo', 100000, '22222222-2222-2222-2222-222222222222'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', 'CC-11-DD', 'Peugeot', 'Partner', 50000, '44444444-4444-4444-4444-444444444444');
