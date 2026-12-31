-- administrador troca a senha do par (pede a própria senha antes; fica no histórico)
create function public.trocar_senha_do_par(p_minha text, p_par uuid, p_nova text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare h uuid; minha text;
begin
  if auth.uid() is null then raise exception 'Sem acesso.'; end if;
  select household_id into h from household_members where user_id = auth.uid() and papel = 'admin';
  if h is null then raise exception 'Só o administrador troca a senha do par.'; end if;
  if p_par = auth.uid() or not exists (select 1 from household_members where user_id = p_par and household_id = h) then raise exception 'Pessoa não encontrada.'; end if;
  if char_length(coalesce(p_nova, '')) not between 8 and 72 then raise exception 'A senha nova precisa ter de 8 a 72 caracteres.'; end if;
  select encrypted_password into minha from auth.users where id = auth.uid();
  if minha is null or extensions.crypt(coalesce(p_minha, ''), minha) <> minha then raise exception 'Sua senha não confere.'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_nova, extensions.gen_salt('bf')), updated_at = now() where id = p_par;
  insert into audit_logs (household_id, user_id, tabela, registro_id, acao, antes, depois)
  values (h, auth.uid(), 'senha', p_par::text, 'UPDATE', null, jsonb_build_object('senha', 'trocada pelo administrador'));
end $$;
revoke execute on function public.trocar_senha_do_par(text, uuid, text) from public, anon;
grant execute on function public.trocar_senha_do_par(text, uuid, text) to authenticated;
