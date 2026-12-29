-- Preços dos artigos por fornecedor (pedido do Paulo, 2026-12-29).
-- A lista geral (artigos) continua a ser uma só, com as suas famílias. Cada artigo pode ter um preço por fornecedor.
create table if not exists public.artigos_fornecedores (
  artigo_id uuid not null references public.artigos(id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores(id) on delete cascade,
  referencia_fornecedor text check (referencia_fornecedor is null or length(btrim(referencia_fornecedor)) between 1 and 50),
  preco numeric(14,4) not null check (preco > 0),                                  -- preço de tabela, sem IVA
  desconto_pct numeric(5,2) not null default 0 check (desconto_pct between 0 and 100),
  preco_atualizado_em date not null default current_date,
  atualizado_por uuid references public.colaboradores(id) on delete set null,
  primary key (artigo_id, fornecedor_id)
);
create index if not exists artigos_fornecedores_fornecedor on public.artigos_fornecedores (fornecedor_id);

alter table public.artigos_fornecedores enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select, insert, update, delete on public.artigos_fornecedores to h2p360_app;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'artigos_fornecedores' and policyname = 'app_tudo') then
      create policy app_tudo on public.artigos_fornecedores for all to h2p360_app using (true) with check (true);
    end if;
  end if;
end $$;
