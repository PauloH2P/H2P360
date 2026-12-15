-- Recomendações do Security Advisor do Supabase
alter function public.set_updated_at() set search_path = public;
revoke execute on function public.colaborador_atual() from public, anon;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.colaborador_atual() to authenticated;
grant execute on function public.is_admin() to authenticated;
