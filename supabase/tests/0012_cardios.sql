-- Testes da 0012: vários cardios com minutos.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
do $$
begin
  insert into public.daily_checkins (dia, cardio, cardio_tipo, cardios)
  values (current_date, true, 'Corrida', '[{"tipo":"Corrida","minutos":30},{"tipo":"Bicicleta","minutos":20},{"tipo":"Futevôlei"}]');
  if (select jsonb_array_length(cardios) from public.daily_checkins where dia = current_date) <> 3 then raise exception 'FALHA: 3 cardios'; end if;
  -- editar depois (fez mais um cardio)
  update public.daily_checkins set cardios = cardios || '[{"tipo":"Caminhada","minutos":15}]' where dia = current_date;
  if (select sum((e->>'minutos')::int) from public.daily_checkins, jsonb_array_elements(cardios) e where dia = current_date) <> 65 then raise exception 'FALHA: soma dos minutos'; end if;
  begin update public.daily_checkins set cardios = '[{"tipo":"Corrida","minutos":0}]'; raise exception 'FALHA: aceitou 0 minutos';
  exception when check_violation then null; end;
  begin update public.daily_checkins set cardios = '[{"tipo":"Corrida","minutos":"trinta"}]'; raise exception 'FALHA: aceitou texto nos minutos';
  exception when check_violation then null; end;
  begin update public.daily_checkins set cardios = '[{"tipo":""}]'; raise exception 'FALHA: aceitou cardio sem nome';
  exception when check_violation then null; end;
  begin update public.daily_checkins set cardios = '{"tipo":"Corrida"}'; raise exception 'FALHA: aceitou objeto solto';
  exception when check_violation then null; end;
  begin update public.daily_checkins set cardios = '[{"tipo":"Corrida","x":"<script>"}]'; raise exception 'FALHA: aceitou campo estranho';
  exception when check_violation then null; end;
  begin update public.daily_checkins set cardios = '[{"tipo":"Corrida","minutos":12.5}]'; raise exception 'FALHA: aceitou minuto quebrado';
  exception when check_violation then null; end;
end $$;
reset role;
