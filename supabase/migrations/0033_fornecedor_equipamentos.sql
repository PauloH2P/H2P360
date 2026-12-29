-- Quarto tipo de fornecedor, Equipamentos (coluna do Excel de fornecedores do Paulo, 2026-12-29).
alter table public.fornecedores drop constraint if exists fornecedores_tipos_check;
alter table public.fornecedores add constraint fornecedores_tipos_check
  check (tipos <@ array['fse', 'material', 'mao_obra', 'equipamentos']::text[] and array_position(tipos, null) is null);
