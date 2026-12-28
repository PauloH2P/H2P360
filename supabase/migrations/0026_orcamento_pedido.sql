-- Dados do pedido de orçamento recebido por email (pedido do Paulo, 2026-12-28): local e tipo da obra, e contacto de quem pediu.
alter table public.orcamentos add column if not exists local_obra text;
alter table public.orcamentos add column if not exists tipo_obra text;
alter table public.orcamentos add column if not exists contacto_email text;
alter table public.orcamentos add column if not exists contacto_telefone text;
