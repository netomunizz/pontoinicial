-- Testes de permissão. Rodados por scripts/migrar.mjs numa transação que é DESFEITA no fim.
-- Qualquer falha levanta exceção.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"B"}'),
 ('00000000-0000-4000-a000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c@exemplo.invalid', '{"nome":"C"}');

-- A cria o casal e faz check-in
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
select set_config('teste.codigo', (select codigo_convite from public.households), true);
insert into public.daily_checkins (dia, treino, dieta) values ('2027-01-01', true, 'seguiu');
insert into public.water_logs (dia, ml) values ('2027-01-01', 500);
do $$ begin
  if (select count(*) from public.audit_logs where tabela = 'daily_checkins') <> 1 then raise exception 'FALHA: auditoria'; end if;
end $$;

-- B entra com o código e vê os dados de A, mas não edita
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
do $$ declare n int; begin
  if (select count(*) from public.daily_checkins) <> 1 then raise exception 'FALHA: B não vê check-in de A'; end if;
  if (select count(*) from public.profiles) <> 2 then raise exception 'FALHA: B não vê perfis do casal'; end if;
  update public.daily_checkins set treino = false;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B editou registro de A'; end if;
  begin
    insert into public.daily_checkins (user_id, dia) values ('00000000-0000-4000-a000-00000000000a', '2027-01-02');
    raise exception 'FALHA: B inseriu em nome de A';
  exception when insufficient_privilege then null; end;
end $$;

-- C (estranho) não vê nada e não entra no casal completo
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.daily_checkins) + (select count(*) from public.profiles where id <> auth.uid())
     + (select count(*) from public.households) <> 0 then raise exception 'FALHA: estranho vê dados'; end if;
  begin
    perform public.entrar_household(current_setting('teste.codigo'));
    raise exception 'FALHA: terceiro entrou no casal';
  exception when raise_exception then
    if sqlerrm like 'FALHA%' then raise; end if;
  end;
  begin
    insert into public.households (nome) values ('x');
    raise exception 'FALHA: insert direto em households';
  exception when insufficient_privilege then null; end;
end $$;

-- visitante sem login não lê nenhuma tabela
reset role;
set local role anon;
do $$ begin
  begin
    perform 1 from public.daily_checkins;
    raise exception 'FALHA: anon leu tabela';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
