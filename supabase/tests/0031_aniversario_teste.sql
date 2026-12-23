insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000da', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-n1@exemplo.invalid', '{"nome":"N1"}'),
 ('00000000-0000-4000-a000-0000000000db', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-n2@exemplo.invalid', '{"nome":"N2"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000da","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.casa', public.criar_household('Casal R')::text, true);
reset role;
insert into public.household_members (household_id, user_id, papel) values (current_setting('t.casa')::uuid, '00000000-0000-4000-a000-0000000000db', 'membro');
update public.profiles set nascimento = '1991-05-06' where id = '00000000-0000-4000-a000-0000000000da';
create function pg_temp.par_ve(q text) returns void language plpgsql as $$ begin
  if (select count(*) from public.agenda where aniversario_de = '00000000-0000-4000-a000-0000000000da' and household_id = current_setting('t.casa')::uuid) <> 1 then raise exception 'FALHA: aniversário sumiu para o par %', q; end if; end $$;
select pg_temp.par_ve('antes');
set local role authenticated;
select public.entrar_modo_teste();
reset role;
select pg_temp.par_ve('no teste');
update public.profiles set nome = 'N1 novo' where id = '00000000-0000-4000-a000-0000000000da';
select pg_temp.par_ve('mudando o nome no teste');
set local role authenticated;
select public.sair_modo_teste();
reset role;
select pg_temp.par_ve('depois de sair');
