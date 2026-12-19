-- H2P360 · SÓ NO SUPABASE: copia as contas existentes do Supabase Auth para public.contas.
-- As passwords continuam a funcionar: o hash bcrypt é verificado uma vez e trocado por scrypt no login seguinte.
-- Num servidor próprio novo, este ficheiro não é preciso.
insert into public.contas (colaborador_id, password_hash, ultimo_acesso)
select c.id, u.encrypted_password, u.last_sign_in_at
  from auth.users u
  join public.colaboradores c on c.user_id = u.id
 where u.encrypted_password like '$2%'
   and (u.banned_until is null or u.banned_until < now())
on conflict (colaborador_id) do nothing;
