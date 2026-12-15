-- H2P360 · Passo 1: colaboradores, login e ferramentas
-- SQL Postgres standard (portável para servidor próprio; só auth.users/auth.uid() são específicos do Supabase)

create type perfil_utilizador as enum ('admin', 'colaborador');
create type estado_ferramenta as enum ('ativa', 'avariada', 'em_reparacao', 'abatida', 'perdida');
create type tipo_movimento as enum ('registo', 'atribuicao', 'transferencia', 'devolucao', 'estado');

create table public.colaboradores (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text unique,
  telefone text,
  perfil perfil_utilizador not null default 'colaborador',
  user_id uuid unique references auth.users(id) on delete set null,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.colaboradores (lower(email));

create table public.ferramentas (
  id uuid primary key default gen_random_uuid(),
  n_inventario text unique,
  marca text,
  prefixo text,
  n_serie text,
  ref_produto text,
  nome text not null,
  categoria text,
  garantia text,
  data_compra date,
  etiqueta text,
  notas text,
  estado estado_ferramenta not null default 'ativa',
  colaborador_id uuid references public.colaboradores(id) on delete set null,
  atribuida_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.ferramentas (colaborador_id);
create index on public.ferramentas (categoria);

create table public.movimentos_ferramenta (
  id bigint generated always as identity primary key,
  ferramenta_id uuid not null references public.ferramentas(id) on delete cascade,
  tipo tipo_movimento not null,
  de_colaborador_id uuid references public.colaboradores(id) on delete set null,
  para_colaborador_id uuid references public.colaboradores(id) on delete set null,
  notas text,
  criado_por uuid references public.colaboradores(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.movimentos_ferramenta (ferramenta_id, created_at desc);

-- updated_at automático
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger trg_colab_updated before update on public.colaboradores for each row execute function public.set_updated_at();
create trigger trg_ferr_updated before update on public.ferramentas for each row execute function public.set_updated_at();

-- Utilizador atual
create or replace function public.colaborador_atual() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.colaboradores where user_id = auth.uid() and ativo
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.colaboradores where user_id = auth.uid() and ativo and perfil = 'admin')
$$;

-- Ao criar uma conta, liga-a ao colaborador com o mesmo email.
-- Só pode criar conta quem já estiver registado como colaborador ativo.
create or replace function public.ligar_conta_colaborador() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.colaboradores
   where lower(email) = lower(new.email) and ativo and user_id is null
   limit 1;
  if v_id is null then
    raise exception 'Email não registado como colaborador da H2P360';
  end if;
  update public.colaboradores set user_id = new.id where id = v_id;
  return new;
end $$;
create trigger trg_ligar_conta after insert on auth.users
  for each row execute function public.ligar_conta_colaborador();

-- Movimentar ferramenta (atribuir, transferir, devolver ao armazém).
-- Admin pode movimentar qualquer ferramenta; colaborador só as que tem consigo.
create or replace function public.movimentar_ferramenta(p_ferramenta uuid, p_para uuid, p_notas text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_atual uuid; v_eu uuid := public.colaborador_atual(); v_tipo tipo_movimento;
begin
  if v_eu is null then raise exception 'Sem sessão de colaborador'; end if;
  select colaborador_id into v_atual from public.ferramentas where id = p_ferramenta for update;
  if not found then raise exception 'Ferramenta não encontrada'; end if;
  if not public.is_admin() and v_atual is distinct from v_eu then
    raise exception 'Só pode transferir ferramentas que estão consigo';
  end if;
  if p_para is not null and not exists (select 1 from public.colaboradores where id = p_para and ativo) then
    raise exception 'Colaborador de destino inválido';
  end if;
  if v_atual is not distinct from p_para then return; end if;
  v_tipo := case when p_para is null then 'devolucao'
                 when v_atual is null then 'atribuicao'
                 else 'transferencia' end;
  update public.ferramentas
     set colaborador_id = p_para, atribuida_em = case when p_para is null then null else now() end
   where id = p_ferramenta;
  insert into public.movimentos_ferramenta (ferramenta_id, tipo, de_colaborador_id, para_colaborador_id, notas, criado_por)
  values (p_ferramenta, v_tipo, v_atual, p_para, nullif(trim(p_notas), ''), v_eu);
end $$;

-- RLS
alter table public.colaboradores enable row level security;
alter table public.ferramentas enable row level security;
alter table public.movimentos_ferramenta enable row level security;

create policy colab_ler on public.colaboradores for select to authenticated using (user_id = auth.uid());

-- Lista mínima (id, nome) para escolher destinatário numa transferência
create or replace function public.lista_colaboradores()
returns table (id uuid, nome text) language sql stable security definer set search_path = public as $$
  select id, nome from public.colaboradores
   where ativo and public.colaborador_atual() is not null
   order by nome
$$;
create policy colab_admin on public.colaboradores for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy ferr_ler on public.ferramentas for select to authenticated
  using (public.is_admin() or colaborador_id = public.colaborador_atual());
create policy ferr_admin on public.ferramentas for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy mov_ler on public.movimentos_ferramenta for select to authenticated
  using (public.is_admin()
         or de_colaborador_id = public.colaborador_atual()
         or para_colaborador_id = public.colaborador_atual());
create policy mov_admin on public.movimentos_ferramenta for insert to authenticated with check (public.is_admin());

revoke execute on function public.movimentar_ferramenta(uuid, uuid, text) from public, anon;
grant execute on function public.movimentar_ferramenta(uuid, uuid, text) to authenticated;
revoke execute on function public.ligar_conta_colaborador() from public, anon, authenticated;

revoke execute on function public.lista_colaboradores() from public, anon;
grant execute on function public.lista_colaboradores() to authenticated;
