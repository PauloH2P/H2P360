-- Guias de transporte (pedido do Paulo, 2026-12-27): preenchidas em Documentos, com a H2P como destinatário e o código da AT.
-- Não confundir com a natureza 'guia', que é a guia de receção dos fornecedores.
alter table public.conf_documentos drop constraint if exists conf_documentos_natureza_check;
alter table public.conf_documentos add constraint conf_documentos_natureza_check
  check (natureza in ('requisicao', 'cotacao', 'encomenda', 'guia', 'fatura', 'transporte', 'outro'));

insert into public.conf_documentos (codigo, nome, tipo_entidade, natureza, obriga_morada_descarga, ordem)
values ('GT', 'Guia de transporte', 'interno', 'transporte', true, 45)
on conflict (codigo) do nothing;
insert into public.conf_documentos_series (conf_documento_id, serie_id)
select c.id, s.id from public.conf_documentos c cross join public.series s where c.codigo = 'GT' and c.natureza = 'transporte'
on conflict do nothing;

create table if not exists public.guias_transporte (
  documento_id uuid primary key references public.documentos(id) on delete cascade,
  morada_carga_id uuid references public.moradas_carga_descarga(id) on delete restrict,
  inicio_transporte timestamp,                                                   -- hora de Portugal
  matricula text check (matricula is null or length(matricula) between 4 and 15),
  at_codigo text check (at_codigo is null or at_codigo ~ '^[A-Za-z0-9-]{4,40}$'),
  at_registado_em timestamptz,
  at_registado_por uuid references public.colaboradores(id) on delete set null
);
alter table public.guias_transporte enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'h2p360_app') then
    grant select, insert, update, delete on public.guias_transporte to h2p360_app;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'guias_transporte' and policyname = 'app_tudo') then
      create policy app_tudo on public.guias_transporte for all to h2p360_app using (true) with check (true);
    end if;
  end if;
end $$;
