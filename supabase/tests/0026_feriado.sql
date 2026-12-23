insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000009a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-g1@exemplo.invalid', '{"nome":"G1"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000009a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal I');
do $$ declare falhou boolean; begin
  insert into public.daily_checkins (user_id, dia, treino, treino_tipo, treino_min) values (auth.uid(), '2027-01-04', true, 'Perna', 60);
  insert into public.daily_checkins (user_id, dia, treino, feriado) values (auth.uid(), '2027-01-01', false, true);
  if (select feriado from public.daily_checkins where user_id = auth.uid() and dia = '2027-01-04') then raise exception 'FALHA: feriado deveria começar desligado'; end if;
  falhou := false; begin update public.daily_checkins set feriado = true where user_id = auth.uid() and dia = '2027-01-04'; exception when check_violation then falhou := true; end;
  if not falhou then raise exception 'FALHA: treino e feriado no mesmo dia'; end if;
  falhou := false; begin update public.daily_checkins set treino_min = 0 where user_id = auth.uid() and dia = '2027-01-04'; exception when check_violation then falhou := true; end;
  if not falhou then raise exception 'FALHA: minutos inválidos'; end if;
  update public.daily_checkins set treino = true, treino_tipo = 'Costas', feriado = false where user_id = auth.uid() and dia = '2027-01-01';
end $$;
reset role;
