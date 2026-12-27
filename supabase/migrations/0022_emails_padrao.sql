-- Emails padrão (BACKOFFICE > Emails Padrão). Aditiva: sem linhas (ou sem a tabela) a app usa o texto de origem que está no código.
create table if not exists public.emails_padrao (
  codigo text primary key check (codigo ~ '^[a-z][a-z0-9_]{1,40}$'),
  assunto text not null check (length(assunto) between 1 and 200),
  corpo text not null check (length(corpo) between 1 and 5000),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.colaboradores(id) on delete set null
);
alter table public.emails_padrao enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select, insert, update, delete on public.emails_padrao to h2p360_app;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'emails_padrao' and policyname = 'app_tudo') then
      create policy app_tudo on public.emails_padrao for all to h2p360_app using (true) with check (true);
    end if;
  end if;
end $$;

insert into public.menu_itens (area_codigo, rotulo, pagina, modulo, ordem, perfis)
select 'backoffice', 'Emails Padrão', 'emails-padrao', 'encomendas', 45,
       (select perfis from public.menu_itens where pagina = 'conf-documentos')
 where not exists (select 1 from public.menu_itens where pagina = 'emails-padrao');
