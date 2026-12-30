insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c1@exemplo.invalid', '{"nome":"C1"}'),
 ('00000000-0000-4000-a000-0000000000c2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c2@exemplo.invalid', '{"nome":"C2"}'),
 ('00000000-0000-4000-a000-0000000000c3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c3@exemplo.invalid', '{"nome":"C3"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.casa', public.criar_household('Casal C')::text, true);
insert into public.accounts (nome, tipo, saldo_inicial, compartilhada) values ('Conta C', 'corrente', 0, true);
reset role;
insert into public.household_members (household_id, user_id, papel) values (current_setting('t.casa')::uuid, '00000000-0000-4000-a000-0000000000c2', 'membro');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c3","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Outro C');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
insert into public.produtos (nome, pede_adicionais) values ('Bolo', true);
insert into public.produtos (nome, tipo) values ('Massa', 'adicional');
insert into public.produto_variacoes (produto_id, nome, valor) select id, '15 cm', 130 from public.produtos where nome = 'Bolo';
insert into public.produto_variacoes (produto_id, nome, valor) select id, 'Cenoura', 5 from public.produtos where nome = 'Massa';
select set_config('t.prods', (select string_agg(id::text, ',') from public.produtos), true);
insert into public.negocios (nome, categoria_entrada, categoria_motoboy) select 'Doces', (select id from public.categories where tipo = 'receita' and nome = 'Salário'), (select id from public.categories where tipo = 'despesa' order by nome limit 1);
select set_config('t.venda', public.salvar_venda(null, null, null, '2027-01-05', '2027-01-08', 'tema', 0, 0,
  '[{"produto_id":null,"nome":"Bolo 15 cm","valor":135,"qtd":1}]'::jsonb, null, 0, 'junto')::text, true);
do $$ begin
  if (select entrega_tipo from public.vendas) <> 'definir' then raise exception 'FALHA: pedido novo não ficou a definir'; end if;
  begin insert into public.produtos (nome, tipo) values ('x', 'brinde'); raise exception 'FALHA: tipo inventado';
  exception when check_violation then null; end;
end $$;
reset role;

-- o par decide a entrega quando fica pronto; editar o pedido não desfaz
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c2","role":"authenticated"}', true);
set local role authenticated;
select public.definir_entrega(current_setting('t.venda')::uuid, 'delivery', 10, 'junto');
select public.salvar_venda(current_setting('t.venda')::uuid, null, null, '2027-01-05', '2027-01-09', 'tema', 0, 0,
  '[{"produto_id":null,"nome":"Bolo 15 cm","valor":135,"qtd":1}]'::jsonb, 'retirada', 0, 'junto');
do $$ begin
  if (select entrega_tipo || taxa_entrega::text from public.vendas) <> 'delivery10.00' then raise exception 'FALHA: editar o pedido mudou a entrega'; end if;
  begin perform public.definir_entrega(current_setting('t.venda')::uuid, 'drone', 0, 'junto'); raise exception 'FALHA: entrega inventada';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin perform public.definir_entrega(current_setting('t.venda')::uuid, 'delivery', -1, 'junto'); raise exception 'FALHA: taxa negativa';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
-- preços em lote
select public.reajustar_precos(array(select id from public.produtos), 'percentual', 10);
do $$ begin
  if (select string_agg(valor::text, ',' order by valor) from public.produto_variacoes) <> '5.50,143.00' then raise exception 'FALHA: reajuste percentual'; end if;
  begin perform public.reajustar_precos(array(select id from public.produtos), 'valor', -6); raise exception 'FALHA: preço negativo';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
select public.reajustar_precos(array(select id from public.produtos where nome = 'Bolo'), 'valor', -3);
do $$ begin
  if (select string_agg(valor::text, ',' order by valor) from public.produto_variacoes) <> '5.50,140.00' then raise exception 'FALHA: reajuste só do bolo'; end if;
end $$;
-- depois de receber, a entrega não muda mais
select public.receber_venda(current_setting('t.venda')::uuid, (select id from public.accounts where nome = 'Conta C'), 'pix', '2027-01-09', null);
do $$ begin
  begin perform public.definir_entrega(current_setting('t.venda')::uuid, 'retirada', 0, 'junto'); raise exception 'FALHA: mudou entrega recebida';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
reset role;

-- outro casal não mexe
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c3","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin perform public.definir_entrega(current_setting('t.venda')::uuid, 'retirada', 0, 'junto'); raise exception 'FALHA: outro casal mudou entrega';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin perform public.reajustar_precos(string_to_array(current_setting('t.prods'), ',')::uuid[], 'percentual', 50); exception when others then null; end;
end $$;
reset role;
do $$ begin
  if (select string_agg(valor::text, ',' order by valor) from public.produto_variacoes v join public.produtos p on p.id = v.produto_id where p.household_id = current_setting('t.casa')::uuid) <> '5.50,140.00' then raise exception 'FALHA: outro casal reajustou'; end if;
end $$;
select 'pedidos e cardápio: ok';
