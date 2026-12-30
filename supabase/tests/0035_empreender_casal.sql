insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e1@exemplo.invalid', '{"nome":"E1"}'),
 ('00000000-0000-4000-a000-0000000000f2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e2@exemplo.invalid', '{"nome":"E2"}'),
 ('00000000-0000-4000-a000-0000000000f3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e3@exemplo.invalid', '{"nome":"E3"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f1","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.casa', public.criar_household('Casal E')::text, true);
insert into public.accounts (nome, tipo, saldo_inicial, compartilhada) values ('Conta E', 'corrente', 0, true);
reset role;
insert into public.household_members (household_id, user_id, papel) values (current_setting('t.casa')::uuid, '00000000-0000-4000-a000-0000000000f2', 'membro');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f3","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Outro E');
reset role;

-- E1 cria cliente, produto e o negócio; E2 (par) vê e edita
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f1","role":"authenticated"}', true);
set local role authenticated;
insert into public.clientes (nome, telefone) values ('Cliente Teste', '71999990000');
insert into public.produtos (nome) values ('Bolo');
insert into public.produto_variacoes (produto_id, nome, valor) select id, 'Pequeno', 80 from public.produtos where nome = 'Bolo';
insert into public.negocios (nome, categoria_entrada, categoria_motoboy) select 'Doces', (select id from public.categories where tipo = 'receita' and nome = 'Salário'), (select id from public.categories where tipo = 'despesa' order by nome limit 1);
insert into public.empreender_datas (nome, tipo, dia) values ('Cliente Teste', 'aniversario', '1990-05-10');
insert into public.empreender_tarefas (titulo, dia, cliente_id) select 'Ligar', '2027-01-10', id from public.clientes where nome = 'Cliente Teste';
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f2","role":"authenticated"}', true);
set local role authenticated;
do $$ declare v uuid; c uuid := (select id from public.clientes where nome = 'Cliente Teste'); conta uuid := (select id from public.accounts where nome = 'Conta E'); begin
  if (select count(*) from public.empreender_tarefas) <> 1 then raise exception 'FALHA: par não vê a tarefa'; end if;
  if (select count(*) from public.clientes) <> 1 or (select cliente_id from public.empreender_datas) <> c then raise exception 'FALHA: data nova não ligou ao cliente de mesmo nome'; end if;
  update public.clientes set obs = 'gosta de chocolate' where id = c;
  if not found then raise exception 'FALHA: par não editou o cliente'; end if;
  begin update public.clientes set dono_id = '00000000-0000-4000-a000-0000000000f3' where id = c; raise exception 'FALHA: dono de fora do casal'; exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  -- venda do negócio de E1, feita pelo par: 2 × 80 + 10 − 5 = 165
  v := public.salvar_venda(null, '00000000-0000-4000-a000-0000000000f1', c, '2027-01-05', null, 'aniversário',
         10, 5, '[{"nome":"Bolo – Pequeno","valor":80,"qtd":2}]'::jsonb);
  if (select total from public.vendas where id = v) <> 165 then raise exception 'FALHA: total da venda'; end if;
  begin update public.vendas set total = 1 where id = v; raise exception 'FALHA: mudou o total direto'; exception when insufficient_privilege then null; end;
  begin perform public.salvar_venda(null, null, c, null, null, null, 0, 999, '[{"nome":"x","valor":10,"qtd":1}]'::jsonb); raise exception 'FALHA: desconto maior que a venda'; exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  perform public.receber_venda(v, conta, 'pix', '2027-01-06');
  if (select count(*) from public.transactions where conta_id = conta and valor = 165 and tipo = 'entrada' and estornado_em is null) <> 1 then raise exception 'FALHA: entrada da venda'; end if;
  if (select recebido_em from public.vendas where id = v) <> '2027-01-06' then raise exception 'FALHA: venda não marcada'; end if;
  begin perform public.receber_venda(v, conta, 'pix', null); raise exception 'FALHA: recebeu duas vezes'; exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin delete from public.vendas where id = v; raise exception 'FALHA: apagou venda recebida'; exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  perform public.desfazer_recebimento(v);
  if (select count(*) from public.transactions where conta_id = conta and valor = 165 and estornado_em is null) <> 0 then raise exception 'FALHA: desfazer não estornou'; end if;
  delete from public.vendas where id = v;
  if (select count(*) from public.venda_itens) <> 0 then raise exception 'FALHA: itens ficaram sem a venda'; end if;
  -- delivery pago junto: +100 venda, +10 taxa, −10 motoboy = saldo +100
  v := public.salvar_venda(null, '00000000-0000-4000-a000-0000000000f1', c, '2027-01-07', '2027-01-08', null, 0, 0,
         '[{"nome":"Bolo","valor":100,"qtd":1}]'::jsonb, 'delivery', 10, 'junto');
  update public.vendas set status = 'fazendo' where id = v;
  if (select status from public.vendas where id = v) <> 'fazendo' then raise exception 'FALHA: par não mudou o andamento'; end if;
  perform public.receber_venda(v, conta, 'pix', '2027-01-08');
  if (select coalesce(sum(valor), 0) from public.transactions where conta_id = conta and estornado_em is null) <> 100 then raise exception 'FALHA: saldo do delivery devia ficar +100'; end if;
  if (select count(*) from public.transactions where conta_id = conta and estornado_em is null) <> 3 then raise exception 'FALHA: delivery devia lançar 3 linhas'; end if;
  perform public.desfazer_recebimento(v);
  if (select count(*) from public.transactions where conta_id = conta and estornado_em is null) <> 0 then raise exception 'FALHA: desfazer devia estornar as 3'; end if;
  -- cliente paga direto ao motoboy: só entra o produto
  v := public.salvar_venda(v, null, c, null, '2027-01-08', null, 0, 0, '[{"nome":"Bolo","valor":100,"qtd":1}]'::jsonb, 'delivery', 10, 'motoboy');
  perform public.receber_venda(v, conta, 'pix', '2027-01-08');
  if (select count(*) from public.transactions where conta_id = conta and estornado_em is null) <> 1 then raise exception 'FALHA: motoboy pago pelo cliente devia lançar só o produto'; end if;
  perform public.desfazer_recebimento(v);
end $$;
reset role;

-- outro casal não vê nem mexe em nada
select set_config('t.cli', (select id from public.clientes where nome = 'Cliente Teste')::text, true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f3","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.clientes) + (select count(*) from public.produtos) + (select count(*) from public.produto_variacoes)
     + (select count(*) from public.empreender_tarefas) + (select count(*) from public.negocios) <> 0 then raise exception 'FALHA: outro casal vê o Empreender'; end if;
  update public.clientes set nome = 'invadido';
  begin perform public.salvar_venda(null, null, current_setting('t.cli')::uuid, null, null, null, 0, 0, '[{"nome":"x","valor":1,"qtd":1}]'::jsonb); raise exception 'FALHA: usou cliente de outro casal'; exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin insert into public.empreender_tarefas (titulo, cliente_id) values ('x', current_setting('t.cli')::uuid); raise exception 'FALHA: tarefa com cliente de outro casal'; exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.clientes where nome = 'invadido') then raise exception 'FALHA: outro casal editou cliente'; end if;
end $$;
