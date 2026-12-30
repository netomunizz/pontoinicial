insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e1@exemplo.invalid', '{"nome":"E1"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal E');
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta E', 'corrente', 0);
insert into public.negocios (nome, categoria_entrada) select 'Doces', id from public.categories where tipo = 'receita' and nome = 'Salário';
select set_config('t.venda', public.salvar_venda(null, null, null, '2027-01-05', null, null, 0, 0, '[{"nome":"Bolo","valor":50,"qtd":1}]', null)::text, true);
select public.receber_venda(current_setting('t.venda')::uuid, (select id from public.accounts where nome = 'Conta E'), 'pix', '2027-01-05', null);
do $$ begin
  begin delete from public.vendas where id = current_setting('t.venda')::uuid; raise exception 'FALHA: apagou venda recebida';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
reset role;
delete from public.households where id in (select household_id from public.household_members where user_id = '00000000-0000-4000-a000-0000000000e1');
do $$ begin
  if exists (select 1 from public.vendas where id = current_setting('t.venda')::uuid) then raise exception 'FALHA: venda ficou depois de apagar o espaço'; end if;
end $$;
select 'apagar espaço com venda recebida: ok';
