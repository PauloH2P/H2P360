-- Ficha do trabalhador (especificação do Paulo, H2P360_modulo_funcionarios.md, 2026-12-20).
-- Os campos ficam em colaboradores (lista única de trabalhadores da H2P e dos subempreiteiros), não numa tabela
-- funcionarios à parte: as obras já estão em obra_trabalhadores e os documentos em documentos_trabalhador.
-- Correspondência com a especificação: contacto = telefone, cat. profissional = categoria, observações = notas,
-- email = email_pessoal (o email existente é o do login). Aditiva: a versão anterior da app continua a funcionar.

alter table public.colaboradores
  add column if not exists morada text,
  add column if not exists localidade text,
  add column if not exists codigo_postal text check (codigo_postal ~ '^[0-9]{4}-[0-9]{3}$'),
  add column if not exists niss text check (niss ~ '^[0-9]{11}$'),
  add column if not exists funcao text,
  add column if not exists num_utente text,
  add column if not exists cc_numero text,
  add column if not exists cc_validade date,
  add column if not exists passaporte_numero text,
  add column if not exists passaporte_validade date,
  add column if not exists tr_numero text,
  add column if not exists tr_validade date,
  add column if not exists nacionalidade text,
  add column if not exists data_nascimento date,
  add column if not exists email_pessoal text,
  add column if not exists iban text check (iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
  add column if not exists contacto_emergencia text,
  add column if not exists parentesco text,
  add column if not exists num_mecanografico text,
  add column if not exists hab_9ano boolean not null default false,
  add column if not exists hab_12ano boolean not null default false,
  add column if not exists hab_ens_superior boolean not null default false,
  add column if not exists curso text,
  add column if not exists estado_civil text,
  add column if not exists cargo text,
  add column if not exists data_admissao date,
  add column if not exists email_empresa text,
  add column if not exists data_saida date,
  add column if not exists contacto_empresa text;

-- NIF único dentro de cada empresa (os colaboradores antigos ainda não têm NIF).
create unique index if not exists colaboradores_empresa_nif on public.colaboradores (empresa_id, nif) where nif is not null;

-- Tipos para os documentos de identificação que vêm da ficha.
insert into public.tipos_documento (codigo, nome, aplica_a, tem_validade, ordem, obrigatorio) values
  ('passaporte', 'Passaporte', 'trabalhador', true, 11, false),
  ('titulo_residencia', 'Título de residência', 'trabalhador', true, 12, false)
on conflict (codigo) do nothing;

-- As validades do CC, passaporte e título de residência da ficha entram nas listas e alertas como documentos
-- (origem 'ficha'; não se apagam na lista, mudam-se na ficha). Colunas novas só no fim da vista.
create or replace view public.documentos_todos with (security_invoker = true) as
  select d.id, d.tipo_codigo, 'obra'::text as entidade, d.obra_id as entidade_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por, 'documento'::text as origem from public.documentos_obra d
  union all
  select d.id, d.tipo_codigo, 'subempreiteiro', d.empresa_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por, 'documento' from public.documentos_subempreiteiro d
  union all
  select d.id, d.tipo_codigo, 'trabalhador', d.colaborador_id, d.descricao, d.link, d.nome_ficheiro,
         d.data_emissao, d.data_validade, d.notas, d.criado_em, d.criado_por, 'documento' from public.documentos_trabalhador d
  union all
  select md5(c.id::text || f.tipo)::uuid, f.tipo, 'trabalhador', c.id, 'N.º ' || f.numero, null, null,
         null, f.validade, null, c.created_at, null, 'ficha'
    from public.colaboradores c
   cross join lateral (values ('cartao_cidadao', c.cc_numero, c.cc_validade),
                              ('passaporte', c.passaporte_numero, c.passaporte_validade),
                              ('titulo_residencia', c.tr_numero, c.tr_validade)) as f(tipo, numero, validade)
   where f.numero is not null and c.ativo;
grant select on public.documentos_todos to h2p360_app;
