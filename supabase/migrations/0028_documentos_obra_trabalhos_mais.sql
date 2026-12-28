-- Pedidos do Paulo de 2026-12-28.

-- ---------- Números com a obra: REQ TS002/0002, ENC IT120/0005, FF TS001/0001 ----------
-- O código da obra ocupa o lugar da série. O número é seguido por tipo de documento, sem recomeçar em cada série,
-- por isso os documentos que já existem ficam com o número que tinham.
alter table public.conf_documentos add column if not exists numero_com_obra boolean not null default false;
update public.conf_documentos set numero_com_obra = true where natureza in ('requisicao', 'encomenda', 'fatura');

-- ---------- Trabalhos a mais (valor negativo = trabalhos a menos) ----------
-- Os aprovados somam-se ao valor adjudicado da obra na margem, na faturação e nas listas.
create table if not exists public.obra_trabalhos_mais (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras(id) on delete cascade,
  numero int not null check (numero > 0),
  descricao text not null check (length(btrim(descricao)) between 1 and 1000),
  valor numeric(14,2) not null,
  data date not null default current_date,
  estado text not null default 'por_aprovar' check (estado in ('por_aprovar', 'aprovado', 'recusado')),
  data_aprovacao date,
  notas text,
  criado_em timestamptz not null default now(),
  criado_por uuid references public.colaboradores(id) on delete set null,
  unique (obra_id, numero)
);
alter table public.obra_trabalhos_mais enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select, insert, update, delete on public.obra_trabalhos_mais to h2p360_app;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'obra_trabalhos_mais' and policyname = 'app_tudo') then
      create policy app_tudo on public.obra_trabalhos_mais for all to h2p360_app using (true) with check (true);
    end if;
  end if;
end $$;
