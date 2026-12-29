-- Tipo de fornecedor (pedido do Paulo, 2026-12-27): FSE, Material e Mão de Obra. Cada fornecedor pode ter vários.
alter table public.fornecedores add column if not exists tipos text[] not null default '{}';
alter table public.fornecedores drop constraint if exists fornecedores_tipos_check;
alter table public.fornecedores add constraint fornecedores_tipos_check
  check (tipos <@ array['fse', 'material', 'mao_obra']::text[] and array_position(tipos, null) is null);
