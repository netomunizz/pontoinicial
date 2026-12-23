-- Testes da 0019: calorias da alimentação são opcionais e com limite.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000002a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-m@exemplo.invalid', '{"nome":"M"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000002a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste M');
do $$
declare ok boolean;
begin
  insert into public.daily_checkins (dia, dieta, dieta_kcal) values ('2027-02-01', 'seguiu', 1800);
  insert into public.daily_checkins (dia, dieta) values ('2027-02-02', 'parcial');
  if (select dieta_kcal from public.daily_checkins where dia = '2027-02-01') <> 1800 then raise exception 'FALHA: kcal da alimentação'; end if;
  if (select dieta_kcal from public.daily_checkins where dia = '2027-02-02') is not null then raise exception 'FALHA: kcal deveria ser opcional'; end if;
  ok := false; begin insert into public.daily_checkins (dia, dieta_kcal) values ('2027-02-03', 0); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: aceitou 0 kcal'; end if;
  ok := false; begin insert into public.daily_checkins (dia, dieta_kcal) values ('2027-02-04', 20000); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: aceitou kcal absurda'; end if;
end $$;
reset role;
