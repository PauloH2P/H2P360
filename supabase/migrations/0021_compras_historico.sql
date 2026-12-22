-- Histórico do ficheiro COMPRAS.xlsx (pedido do Paulo, 2026-12-20). Fica à parte dos mapas comparativos porque o Excel tem
-- vários fornecedores por especialidade, menos-valias negativas e compras sem data ou sem fornecedor.
-- Carrega-se em FINANCEIRO > Compras > Importar histórico; cada importação substitui a anterior.

create table if not exists public.compras_historico (
  id uuid primary key default gen_random_uuid(),
  linha int not null unique,                                                     -- linha no Excel
  obra_id uuid not null references public.obras(id) on delete restrict,
  familia_codigo text not null references public.familias(codigo) on update cascade on delete restrict,
  tipo text not null default 'material' check (tipo in ('material', 'mao_obra')),
  venda numeric(14,2),                                                           -- negativos: menos-valias
  seco numeric(14,2),
  objetivo numeric(14,2),
  compra numeric(14,2),
  data date,
  fornecedor_id uuid references public.fornecedores(id) on delete set null,
  fornecedor_texto text,                                                         -- como está escrito no Excel
  observacoes text,
  anulado boolean not null default false,
  importado_em timestamptz not null default now(),
  importado_por uuid references public.colaboradores(id) on delete set null
);
create index if not exists compras_historico_obra on public.compras_historico (obra_id);
create index if not exists compras_historico_data on public.compras_historico (data);

alter table public.compras_historico enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select, insert, update, delete on public.compras_historico to h2p360_app;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'compras_historico' and policyname = 'app_tudo') then
      create policy app_tudo on public.compras_historico for all to h2p360_app using (true) with check (true);
    end if;
  end if;
end $$;

-- Subobras já usadas no SharePoint e no COMPRAS (IE024.9, IE058.5).
alter table public.obras drop constraint if exists obras_codigo_check;
alter table public.obras add constraint obras_codigo_check check (codigo ~ '^[A-Z]{2}[0-9]{3,5}(\.[0-9]{1,2})?$');
