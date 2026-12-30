insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b1@exemplo.invalid', '{"nome":"B1"}'),
 ('00000000-0000-4000-a000-0000000000b3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b3@exemplo.invalid', '{"nome":"B3"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000b3","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Outro B');
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta de fora', 'corrente', 0);
select set_config('t.fora', (select id::text from public.accounts where nome = 'Conta de fora'), true);
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal B');
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta B', 'corrente', 0);
insert into public.negocios (nome, conta_padrao) select 'Doces', id from public.accounts where nome = 'Conta B';
do $$ begin
  if (select a.nome from public.negocios n join public.accounts a on a.id = n.conta_padrao) <> 'Conta B' then raise exception 'FALHA: conta padrão não gravou'; end if;
  begin update public.negocios set conta_padrao = current_setting('t.fora')::uuid; raise exception 'FALHA: aceitou conta de outro casal';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
reset role;
select 'conta padrão: ok';
