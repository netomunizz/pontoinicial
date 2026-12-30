insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c1@exemplo.invalid', '{"nome":"C1"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal C');
insert into public.agenda (tipo, titulo, dia, ate) values ('lembrete', 'Viagem', '2027-01-10', '2027-01-20');
insert into public.workout_plans (nome) values ('Perna');
insert into public.workout_exercises (ficha_id, nome, series, unidade) select id, 'Leg press', 4, 'placas' from public.workout_plans;
insert into public.workout_sessions (ficha_id, dia, series) select id, '2027-01-04', '{"x": 2}' from public.workout_plans;
insert into public.exercise_loads (nome, dia, carga_kg, unidade) values ('Leg press', '2027-01-04', 8, 'placas');
do $$ begin
  if (select ate from public.agenda where titulo = 'Viagem') <> '2027-01-20' then raise exception 'FALHA: fim do lembrete não gravou'; end if;
  begin update public.agenda set ate = '2027-01-01' where titulo = 'Viagem'; raise exception 'FALHA: aceitou fim antes do começo';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin update public.workout_exercises set unidade = 'libras'; raise exception 'FALHA: aceitou unidade estranha';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin update public.workout_sessions set series = '[1]'; raise exception 'FALHA: aceitou séries que não são objeto';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  if (select unidade from public.exercise_loads) <> 'placas' then raise exception 'FALHA: unidade da carga'; end if;
end $$;
reset role;
select 'período e treino: ok';
