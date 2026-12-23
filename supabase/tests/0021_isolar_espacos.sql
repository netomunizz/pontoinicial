-- Testes da 0021: no modo teste, check-in/peso do mesmo dia não batem nos reais e apagar não alcança o real.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000004a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-i@exemplo.invalid', '{"nome":"I"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000004a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal I');
insert into public.daily_checkins (dia, treino, dieta) values ('2027-04-01', true, 'seguiu');
insert into public.body_metrics (dia, peso_kg) values ('2027-04-01', 80);
select public.entrar_modo_teste();
do $$ begin
  insert into public.daily_checkins (dia, treino, dieta) values ('2027-04-01', false, 'nao')
    on conflict (household_id, user_id, dia) do update set treino = excluded.treino;
  insert into public.body_metrics (dia, peso_kg) values ('2027-04-01', 70);
  update public.daily_checkins set dieta = 'parcial' where user_id = auth.uid();
  delete from public.daily_checkins where user_id = auth.uid() and dia = '2027-04-01';
  delete from public.body_metrics where user_id = auth.uid();
end $$;
select public.sair_modo_teste();
do $$ begin
  if (select treino from public.daily_checkins where dia = '2027-04-01') is distinct from true then raise exception 'FALHA: o teste mexeu no check-in real'; end if;
  if (select dieta from public.daily_checkins where dia = '2027-04-01') <> 'seguiu' then raise exception 'FALHA: o teste editou o check-in real'; end if;
  if (select peso_kg from public.body_metrics where dia = '2027-04-01') <> 80 then raise exception 'FALHA: o teste mexeu no peso real'; end if;
end $$;
reset role;
