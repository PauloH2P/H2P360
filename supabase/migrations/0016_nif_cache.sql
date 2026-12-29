-- Consulta de NIF no NIF.PT (clientes, donos de obra, subempreiteiros e fornecedores).
-- A chave NIFPT_API_KEY fica só no servidor da app; cada NIF consultado guarda-se aqui para não gastar
-- créditos duas vezes. Aditiva: a versão anterior da app não usa esta tabela.

create table if not exists public.nif_cache (
  nif text primary key check (nif ~ '^[0-9]{9}$'),
  dados jsonb not null,                -- resposta já convertida (nome, morada, cp, localidade, cae, contactos, estado)
  consultado_em timestamptz not null default now()
);

grant select, insert, update, delete on public.nif_cache to h2p360_app;
alter table public.nif_cache enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'nif_cache' and policyname = 'app_tudo') then
    create policy app_tudo on public.nif_cache for all to h2p360_app using (true) with check (true);
  end if;
end $$;
