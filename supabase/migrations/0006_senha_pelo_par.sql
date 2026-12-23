-- 0006 Login sem e-mail: a senha esquecida é redefinida pelo par.
-- Só funciona entre os dois membros do MESMO casal; fica no histórico.
create or replace function public.redefinir_senha_do_par(p_par uuid, p_senha text) returns void
language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  if p_par = auth.uid() then raise exception 'para a sua senha use "Alterar senha"'; end if;
  if not privado.mesmo_household(p_par) then raise exception 'só é possível redefinir a senha do seu par'; end if;
  if p_senha is null or char_length(p_senha) < 8 or char_length(p_senha) > 72 then
    raise exception 'a senha precisa ter de 8 a 72 caracteres';
  end if;
  update auth.users set encrypted_password = extensions.crypt(p_senha, extensions.gen_salt('bf')), updated_at = now()
  where id = p_par;
  insert into public.audit_logs (household_id, user_id, tabela, registro_id, acao, antes, depois)
  values (privado.meu_household(), auth.uid(), 'auth.users', p_par::text, 'UPDATE', null, '{"senha":"redefinida pelo par"}');
end $$;
revoke execute on function public.redefinir_senha_do_par(uuid, text) from public, anon;
grant execute on function public.redefinir_senha_do_par(uuid, text) to authenticated;
