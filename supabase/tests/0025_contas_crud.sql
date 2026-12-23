insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000008a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-f1@exemplo.invalid', '{"nome":"F1"}'),
 ('00000000-0000-4000-a000-00000000008b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-f2@exemplo.invalid', '{"nome":"F2"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000008a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal G');
do $$ declare a uuid; b uuid; k uuid; c uuid; f uuid; n int; falhou boolean; s0 numeric; comp date; begin
  insert into public.categories (nome, tipo) values ('Teste contas', 'despesa') returning id into c;
  perform public.criar_contas_mensais('Escola', 100, date '2027-01-31', 4, null, false);
  select id into a from public.bills where descricao = 'Escola' and vencimento = '2027-02-28';
  -- só esta
  n := public.editar_conta(a, 'Escola B', 150, date '2027-02-20', c, false, false);
  if n <> 1 or not exists (select 1 from public.bills where id = a and descricao = 'Escola B' and valor = 150 and vencimento = '2027-02-20' and categoria_id = c) then raise exception 'FALHA: editar só esta'; end if;
  if (select count(*) from public.bills where descricao = 'Escola' and valor = 100) <> 3 then raise exception 'FALHA: mexeu nas outras'; end if;
  -- esta e as próximas, com o dia certo em cada mês
  select id into a from public.bills where descricao = 'Escola' and vencimento = '2027-01-31';
  n := public.editar_conta(a, 'Escola C', 170, date '2027-01-10', c, false, true);
  if n <> 3 or (select array_agg(vencimento order by vencimento) from public.bills where descricao = 'Escola C' and valor = 170) <> array[date '2027-01-10', '2027-03-10', '2027-04-10'] then raise exception 'FALHA: editar próximas (%)', n; end if;
  -- apagar
  select id into a from public.bills where descricao = 'Escola C' and vencimento = '2027-03-10';
  n := public.apagar_conta(a, true);
  if n <> 2 or (select count(*) from public.bills where descricao = 'Escola C' and status = 'pendente') <> 1 then raise exception 'FALHA: apagar próximas'; end if;
  falhou := false; begin perform public.editar_conta(a, 'x', 1, date '2027-03-10'); exception when others then falhou := true; end; if not falhou then raise exception 'FALHA: editou conta apagada'; end if;
  -- cobrança de Categorias: uma pode, todas não
  insert into public.fornecedores (categoria_id, nome, valor_fixo, dia_vencimento) values (c, 'Forn', 50, 28) returning id into f;
  select id into a from public.bills where cobranca_de = f order by vencimento limit 1;
  perform public.editar_conta(a, 'Forn uma vez', 55, current_date + 40, c, false, false);
  falhou := false; begin perform public.apagar_conta(a, true); exception when others then falhou := true; end; if not falhou then raise exception 'FALHA: cobrança mensal em lote'; end if;
  -- pagar várias: tudo ou nada
  insert into public.accounts (household_id, user_id, nome, tipo, saldo_inicial) values (privado.meu_household(), auth.uid(), 'Banco G', 'corrente', 1000) returning id into k;
  perform public.criar_contas_mensais('Agua G', 1, current_date, 1, null, true);
  perform public.criar_contas_mensais('Gas G', 80, current_date, 1, null, false);
  select id into a from public.bills where descricao = 'Agua G'; select id into b from public.bills where descricao = 'Gas G';
  falhou := false; begin perform public.pagar_varias(jsonb_build_array(jsonb_build_object('id', b), jsonb_build_object('id', a)), '[]', k, current_date); exception when others then falhou := true; end;
  if not falhou or (select status from public.bills where id = b) <> 'pendente' then raise exception 'FALHA: pagou pela metade'; end if;
  insert into public.credit_cards (household_id, user_id, nome, limite, dia_fechamento, dia_vencimento) values (privado.meu_household(), auth.uid(), 'Cartao G', 1000, 3, 10) returning id into f;
  perform public.comprar_cartao(f, 'Compra G', 200, 1, current_date, null);
  select competencia into comp from public.faturas where cartao_id = f;
  n := public.pagar_varias(jsonb_build_array(jsonb_build_object('id', b), jsonb_build_object('id', a, 'valor', 45.5)), jsonb_build_array(jsonb_build_object('cartao', f, 'competencia', comp)), k, current_date);
  select saldo into s0 from public.saldos where conta_id = k;
  if n <> 3 or s0 <> 674.50 then raise exception 'FALHA: pagar várias (% / %)', n, s0; end if;
  if (select restante from public.faturas where cartao_id = f) <> 0 then raise exception 'FALHA: fatura não ficou paga no cartão'; end if;
end $$;
-- outro casal não mexe
select set_config('test.conta', (select id::text from public.bills where descricao = 'Escola C' and status = 'pendente'), true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000008b","role":"authenticated"}', true);
select public.criar_household('Casal H');
do $$ declare a uuid := current_setting('test.conta')::uuid; ok int := 0; begin
  begin perform public.editar_conta(a, 'invasor', 1, current_date); ok := ok + 1; exception when others then null; end;
  begin perform public.apagar_conta(a); ok := ok + 1; exception when others then null; end;
  begin perform public.pagar_varias(jsonb_build_array(jsonb_build_object('id', a)), '[]'); ok := ok + 1; exception when others then null; end;
  if ok > 0 then raise exception 'FALHA: outro casal mexeu na conta'; end if;
end $$;
reset role;
