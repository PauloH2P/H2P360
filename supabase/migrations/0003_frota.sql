-- H2P360 · Passo 3: frota automóvel
create type estado_viatura as enum ('ativa', 'inativa', 'vendida', 'abatida');
create type tipo_evento_viatura as enum ('km', 'revisao', 'inspecao', 'reparacao', 'pneus', 'avaria', 'seguro', 'iuc', 'nota');

create table public.viaturas (
  id uuid primary key default gen_random_uuid(),
  matricula text not null unique,
  marca text,
  modelo text,
  data_matricula date,
  mes_iuc smallint check (mes_iuc between 1 and 12),
  data_aquisicao date,
  km_aquisicao integer,
  km_atual integer,
  km_proxima_revisao integer,
  data_proxima_ipo date,
  data_seguro date,
  estado estado_viatura not null default 'ativa',
  colaborador_id uuid references public.colaboradores(id) on delete set null,
  localizacao text,             -- quando não está com um colaborador: Escritório, Oficina…
  atribuida_em timestamptz,
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.viaturas (colaborador_id);
create trigger trg_viat_updated before update on public.viaturas for each row execute function public.set_updated_at();

create table public.eventos_viatura (
  id bigint generated always as identity primary key,
  viatura_id uuid not null references public.viaturas(id) on delete cascade,
  tipo tipo_evento_viatura not null,
  data date not null default current_date,
  km integer,
  custo numeric(10,2),
  descricao text,
  criado_por uuid references public.colaboradores(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.eventos_viatura (viatura_id, data desc);

create table public.movimentos_viatura (
  id bigint generated always as identity primary key,
  viatura_id uuid not null references public.viaturas(id) on delete cascade,
  data timestamptz not null default now(),
  de_colaborador_id uuid references public.colaboradores(id) on delete set null,
  para_colaborador_id uuid references public.colaboradores(id) on delete set null,
  para_texto text,              -- nome/local tal como estava no Excel, ou local (Oficina…)
  km integer,
  notas text,
  criado_por uuid references public.colaboradores(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.movimentos_viatura (viatura_id, data desc);

-- Quem pode mexer numa viatura: admin ou quem a tem atribuída
create or replace function public.pode_gerir_viatura(p_viatura uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.viaturas where id = p_viatura and colaborador_id = public.colaborador_atual())
$$;

-- Registar evento (km, revisão, inspeção…). Atualiza km atual se for maior.
create or replace function public.registar_evento_viatura(
  p_viatura uuid, p_tipo tipo_evento_viatura, p_data date, p_km integer, p_custo numeric, p_descricao text)
returns void language plpgsql security definer set search_path = public as $$
declare v_eu uuid := public.colaborador_atual();
begin
  if v_eu is null then raise exception 'Sem sessão de colaborador'; end if;
  if not public.pode_gerir_viatura(p_viatura) then raise exception 'Só pode registar eventos na viatura que tem consigo'; end if;
  if p_tipo = 'km' and p_km is null then raise exception 'Indique os km'; end if;
  insert into public.eventos_viatura (viatura_id, tipo, data, km, custo, descricao, criado_por)
  values (p_viatura, p_tipo, coalesce(p_data, current_date), p_km, p_custo, nullif(trim(p_descricao), ''), v_eu);
  if p_km is not null then
    update public.viaturas set km_atual = p_km where id = p_viatura and (km_atual is null or km_atual < p_km);
  end if;
end $$;

-- Trocar viatura: para colaborador (p_para) ou para um local (p_local, ex.: Escritório, Oficina)
create or replace function public.trocar_viatura(p_viatura uuid, p_para uuid, p_local text, p_km integer, p_notas text)
returns void language plpgsql security definer set search_path = public as $$
declare v_eu uuid := public.colaborador_atual(); v_atual uuid; v_nome text;
begin
  if v_eu is null then raise exception 'Sem sessão de colaborador'; end if;
  if not public.pode_gerir_viatura(p_viatura) then raise exception 'Só pode passar a viatura que tem consigo'; end if;
  if p_para is null and nullif(trim(p_local), '') is null then raise exception 'Indique o colaborador ou o local'; end if;
  if p_para is not null then
    select nome into v_nome from public.colaboradores where id = p_para and ativo;
    if v_nome is null then raise exception 'Colaborador de destino inválido'; end if;
  end if;
  select colaborador_id into v_atual from public.viaturas where id = p_viatura for update;
  update public.viaturas
     set colaborador_id = p_para,
         localizacao = case when p_para is null then trim(p_local) else null end,
         atribuida_em = now(),
         km_atual = greatest(coalesce(km_atual, 0), coalesce(p_km, 0))
   where id = p_viatura;
  insert into public.movimentos_viatura (viatura_id, de_colaborador_id, para_colaborador_id, para_texto, km, notas, criado_por)
  values (p_viatura, v_atual, p_para, coalesce(v_nome, trim(p_local)), p_km, nullif(trim(p_notas), ''), v_eu);
  if p_km is not null then
    insert into public.eventos_viatura (viatura_id, tipo, km, descricao, criado_por)
    values (p_viatura, 'km', p_km, 'Km na troca de viatura', v_eu);
  end if;
end $$;

alter table public.viaturas enable row level security;
alter table public.eventos_viatura enable row level security;
alter table public.movimentos_viatura enable row level security;

create policy viat_ler on public.viaturas for select to authenticated
  using (public.is_admin() or colaborador_id = public.colaborador_atual());
create policy viat_admin on public.viaturas for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy evv_ler on public.eventos_viatura for select to authenticated using (public.pode_gerir_viatura(viatura_id));
create policy evv_admin on public.eventos_viatura for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy movv_ler on public.movimentos_viatura for select to authenticated
  using (public.is_admin() or public.pode_gerir_viatura(viatura_id)
         or de_colaborador_id = public.colaborador_atual() or para_colaborador_id = public.colaborador_atual());
create policy movv_admin on public.movimentos_viatura for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke execute on function public.pode_gerir_viatura(uuid) from public, anon;
revoke execute on function public.registar_evento_viatura(uuid, tipo_evento_viatura, date, integer, numeric, text) from public, anon;
revoke execute on function public.trocar_viatura(uuid, uuid, text, integer, text) from public, anon;
grant execute on function public.pode_gerir_viatura(uuid) to authenticated;
grant execute on function public.registar_evento_viatura(uuid, tipo_evento_viatura, date, integer, numeric, text) to authenticated;
grant execute on function public.trocar_viatura(uuid, uuid, text, integer, text) to authenticated;
