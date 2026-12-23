-- Testes da 0018: calorias opcionais; contas lançadas N meses.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000001a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-k@exemplo.invalid', '{"nome":"K"}'),
 ('00000000-0000-4000-a000-00000000001c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-l@exemplo.invalid', '{"nome":"L"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000001a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste K');
do $$
declare ok boolean; n int;
begin
  insert into public.daily_checkins (dia, treino, treino_kcal, cardio, cardios)
  values ('2027-01-04', true, 350, true, '[{"tipo":"Corrida","minutos":30,"kcal":280},{"tipo":"Bicicleta","minutos":20}]');
  if (select treino_kcal from public.daily_checkins where dia = '2027-01-04') <> 350 then raise exception 'FALHA: kcal do treino'; end if;
  ok := false; begin insert into public.daily_checkins (dia, cardios) values ('2027-01-05', '[{"tipo":"Corrida","kcal":0}]'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: aceitou kcal zero'; end if;
  ok := false; begin insert into public.daily_checkins (dia, cardios) values ('2027-01-06', '[{"tipo":"Corrida","kcal":"x"}]'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: aceitou kcal texto'; end if;
  ok := false; begin insert into public.daily_checkins (dia, treino_kcal) values ('2027-01-07', 9000); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: aceitou kcal absurda'; end if;
  -- desfazer check-in
  delete from public.daily_checkins where dia = '2027-01-04';
  if exists (select 1 from public.daily_checkins where dia = '2027-01-04') then raise exception 'FALHA: não desfez o check-in'; end if;

  n := public.criar_contas_mensais('Internet – FBNet', 65, '2027-01-31', 12);
  if (select count(*) from public.bills where descricao = 'Internet – FBNet') <> 12 then raise exception 'FALHA: não criou 12 contas'; end if;
  if (select vencimento from public.bills where descricao = 'Internet – FBNet' order by vencimento offset 1 limit 1) <> '2027-02-28' then raise exception 'FALHA: fevereiro'; end if;
  if (select max(vencimento) from public.bills where descricao = 'Internet – FBNet') <> '2027-12-31' then raise exception 'FALHA: dezembro'; end if;
  ok := false; begin perform public.criar_contas_mensais('x', 10, '2027-01-01', 0); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: aceitou 0 meses'; end if;
  ok := false; begin perform public.criar_contas_mensais('x', 10, '2027-01-01', 61); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: aceitou 61 meses'; end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000001c","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.bills where descricao = 'Internet – FBNet') then raise exception 'FALHA: outra pessoa vê as contas'; end if;
end $$;
reset role;
