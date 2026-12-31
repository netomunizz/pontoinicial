insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, encrypted_password) values
 ('00000000-0000-4000-a000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e1@exemplo.invalid', '{"nome":"E1"}', extensions.crypt('senha-do-admin', extensions.gen_salt('bf'))),
 ('00000000-0000-4000-a000-0000000000e2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e2@exemplo.invalid', '{"nome":"E2"}', extensions.crypt('senha-antiga', extensions.gen_salt('bf'))),
 ('00000000-0000-4000-a000-0000000000e3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e3@exemplo.invalid', '{"nome":"E3"}', extensions.crypt('senha-de-fora', extensions.gen_salt('bf')));
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e3","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal de fora');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal E');
select set_config('teste.codigo', (select codigo_convite from public.households), true);
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e2","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
-- o membro (não admin) não troca a senha do admin
do $$ begin
  begin perform public.trocar_senha_do_par('senha-antiga', '00000000-0000-4000-a000-0000000000e1', 'qualquer-coisa'); raise exception 'FALHA: membro trocou a senha do admin';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin perform public.trocar_senha_do_par('errada', '00000000-0000-4000-a000-0000000000e2', 'senha-nova-123'); raise exception 'FALHA: aceitou a senha do admin errada';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin perform public.trocar_senha_do_par('senha-do-admin', '00000000-0000-4000-a000-0000000000e2', 'curta'); raise exception 'FALHA: aceitou senha curta';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin perform public.trocar_senha_do_par('senha-do-admin', '00000000-0000-4000-a000-0000000000e3', 'senha-nova-123'); raise exception 'FALHA: trocou a senha de outro casal';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin perform public.trocar_senha_do_par('senha-do-admin', '00000000-0000-4000-a000-0000000000e1', 'senha-nova-123'); raise exception 'FALHA: usou para a própria senha';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  perform public.trocar_senha_do_par('senha-do-admin', '00000000-0000-4000-a000-0000000000e2', 'senha-nova-123');
end $$;
reset role;
do $$ begin
  if (select encrypted_password from auth.users where id = '00000000-0000-4000-a000-0000000000e2') <> extensions.crypt('senha-nova-123', (select encrypted_password from auth.users where id = '00000000-0000-4000-a000-0000000000e2')) then raise exception 'FALHA: a senha nova não vale'; end if;
  if (select encrypted_password from auth.users where id = '00000000-0000-4000-a000-0000000000e3') <> extensions.crypt('senha-de-fora', (select encrypted_password from auth.users where id = '00000000-0000-4000-a000-0000000000e3')) then raise exception 'FALHA: mexeu em outra pessoa'; end if;
  if not exists (select 1 from public.audit_logs where tabela = 'senha' and registro_id = '00000000-0000-4000-a000-0000000000e2') then raise exception 'FALHA: não ficou no histórico'; end if;
end $$;
select 'senha do par: ok';
