-- Nome de quem lançou, para o filtro "Lançado por" de Saídas e Entradas do Combustível.
-- A tabela `usuarios` só mostra o próprio registro a quem não administra usuários, e as
-- RPCs da auditoria e dos outros módulos devolvem vazio para quem só tem Combustível.
-- Mesmo desenho de `nomes_usuarios_frete` / `nomes_usuarios_manutencao`.
create or replace function public.nomes_usuarios_combustivel(p_ids uuid[])
returns table(id uuid, nome text) language sql stable security definer set search_path to '' as $$
  select u.id, u.nome from public.usuarios u
  where u.id = any (p_ids) and public.fn_ve_combustivel();
$$;
revoke all on function public.nomes_usuarios_combustivel(uuid[]) from public, anon;
grant execute on function public.nomes_usuarios_combustivel(uuid[]) to authenticated;
