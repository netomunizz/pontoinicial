insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000009a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-h1@exemplo.invalid', '{"nome":"H1"}'),
 ('00000000-0000-4000-a000-00000000009b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-h2@exemplo.invalid', '{"nome":"H2"}'),
 ('00000000-0000-4000-a000-00000000009c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-h3@exemplo.invalid', '{"nome":"H3"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000009a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal I');
reset role;
insert into public.household_members (household_id, user_id) select household_id, '00000000-0000-4000-a000-00000000009b' from public.household_members where user_id = '00000000-0000-4000-a000-00000000009a';
set local role authenticated;
do $$ declare eu uuid := auth.uid(); par uuid := '00000000-0000-4000-a000-00000000009b'; k uuid; k2 uuid; vazia uuid; cart uuid; a uuid; b uuid; t uuid; cp uuid; tr uuid; comp date; n int; s numeric; falhou boolean; antes int;
begin
  insert into public.accounts (nome, tipo, saldo_inicial) values ('Banco I', 'corrente', 1000) returning id into k;
  insert into public.accounts (nome, tipo, saldo_inicial) values ('Banco J', 'corrente', 0) returning id into k2;
  insert into public.accounts (nome, tipo, saldo_inicial) values ('Vazia', 'corrente', 0) returning id into vazia;
  insert into public.credit_cards (household_id, user_id, nome, limite, dia_fechamento, dia_vencimento) values (privado.meu_household(), eu, 'Cartao I', 5000, 3, 10) returning id into cart;
  perform public.criar_contas_mensais('Luz I', 100, current_date, 1, null, false);
  perform public.criar_contas_mensais('Agua I', 50, current_date, 1, null, false);
  select id into a from public.bills where descricao = 'Luz I'; select id into b from public.bills where descricao = 'Agua I';
  cp := public.comprar_por(par, cart, 'Compra I', 200, 2, current_date, null);
  if (select responsavel_id from public.card_purchases where id = cp) <> par then raise exception 'FALHA: comprar_por não gravou de quem é'; end if;
  select min(competencia) into comp from public.installments where compra_id = cp;

  -- pagar várias e desfazer tudo volta exatamente ao começo
  perform public.pagar_varias(jsonb_build_array(jsonb_build_object('id', a), jsonb_build_object('id', b)), jsonb_build_array(jsonb_build_object('cartao', cart, 'competencia', comp)), k, current_date);
  select saldo into s from public.saldos where conta_id = k; if s <> 750 then raise exception 'FALHA: saldo depois de pagar %', s; end if;
  if (select pago_por from public.bills where id = a) <> eu then raise exception 'FALHA: não gravou quem pagou'; end if;

  -- quem pagou pode ser corrigido, e a saída acompanha
  perform public.trocar_pagador(a, par);
  if (select t2.responsavel_id from public.transactions t2 join public.bills x on x.transacao_id = t2.id where x.id = a) <> par or (select pago_por from public.bills where id = a) <> par
    then raise exception 'FALHA: trocar pagador'; end if;

  -- fatura paga: a compra não some nem muda de valor, mas o nome pode mudar
  falhou := false; begin perform public.estornar_compra(cp); exception when others then falhou := true; end;
  if not falhou then raise exception 'FALHA: apagou compra de fatura paga'; end if;
  falhou := false; begin perform public.editar_compra(cp, 'Compra I', 20, 1, current_date, null); exception when others then falhou := true; end;
  if not falhou then raise exception 'FALHA: mudou valor de compra em fatura paga'; end if;
  perform public.editar_compra_por(eu, cp, 'Compra nova', 200, 2, current_date, null);
  if (select descricao || responsavel_id from public.card_purchases where id = cp) <> 'Compra nova' || eu then raise exception 'FALHA: editar nome da compra'; end if;

  -- compra tardia: a fatura é paga em duas vezes; desfazer tira só o último pagamento
  perform public.comprar_cartao(cart, 'Tardia', 30, 1, current_date, null);
  perform public.pagar_fatura(cart, comp, k);
  n := public.desfazer_varias('[]', jsonb_build_array(jsonb_build_object('cartao', cart, 'competencia', comp)));
  if (select restante from public.faturas where cartao_id = cart and competencia = comp) <> 30 then raise exception 'FALHA: desfez pagamento demais'; end if;

  -- tudo ou nada
  falhou := false; begin perform public.desfazer_varias(jsonb_build_array(jsonb_build_object('id', a), jsonb_build_object('id', gen_random_uuid())), '[]'); exception when others then falhou := true; end;
  if not falhou or (select status from public.bills where id = a) <> 'paga' then raise exception 'FALHA: desfez pela metade'; end if;
  n := public.desfazer_varias(jsonb_build_array(jsonb_build_object('id', a), jsonb_build_object('id', b)), jsonb_build_array(jsonb_build_object('cartao', cart, 'competencia', comp)));
  select saldo into s from public.saldos where conta_id = k;
  if n <> 3 or s <> 1000 then raise exception 'FALHA: desfazer várias % %', n, s; end if;
  if exists (select 1 from public.bills where id in (a, b) and (status <> 'pendente' or pago_por is not null)) then raise exception 'FALHA: conta não voltou'; end if;
  if (select utilizado from public.limites where cartao_id = cart) <> 230 then raise exception 'FALHA: dívida do cartão'; end if;
  perform public.estornar_compra(cp);

  -- por fora: também grava quem pagou
  perform public.pagar_conta(a, null); if (select pago_por from public.bills where id = a) <> eu then raise exception 'FALHA: por fora sem quem pagou'; end if;
  perform public.trocar_pagador(a, par); perform public.desfazer_pagamento(a);

  -- lançamento já com a pessoa; se a pessoa não é do casal, nada fica gravado
  t := public.lancar_por(par, k, 'entrada', 10, current_date, 'Venda', null);
  if (select responsavel_id from public.transactions where id = t) <> par then raise exception 'FALHA: lancar_por'; end if;
  select count(*) into antes from public.transactions;
  falhou := false; begin perform public.lancar_por(gen_random_uuid(), k, 'entrada', 10, current_date, 'Intruso', null); exception when others then falhou := true; end;
  if not falhou or (select count(*) from public.transactions) <> antes then raise exception 'FALHA: gravou pela metade'; end if;
  perform public.editar_lancamento_por(eu, t, k2, 15, current_date, 'Venda B', null);
  if (select saldo from public.saldos where conta_id = k) <> 1000 or (select saldo from public.saldos where conta_id = k2) <> 15 then raise exception 'FALHA: trocar a conta do lançamento'; end if;

  tr := public.transferir(k, k2, 100, current_date, 'Pix');
  perform public.editar_transferencia(tr, 40, current_date, 'Pix B');
  if (select saldo from public.saldos where conta_id = k) <> 960 or (select saldo from public.saldos where conta_id = k2) <> 55 then raise exception 'FALHA: editar transferência'; end if;

  perform public.excluir_banco('conta', vazia);
  falhou := false; begin perform public.excluir_banco('conta', k); exception when others then falhou := true; end;
  if not falhou or not exists (select 1 from public.accounts where id = k) then raise exception 'FALHA: apagou conta com histórico'; end if;
  insert into public.credit_cards (household_id, user_id, nome, dia_fechamento, dia_vencimento) values (privado.meu_household(), eu, 'Sem uso', 3, 10) returning id into vazia;
  perform set_config('t.vazio', vazia::text, true);
  perform set_config('t.a', a::text, true); perform set_config('t.k', k::text, true); perform set_config('t.cart', cart::text, true); perform set_config('t.tr', tr::text, true); perform set_config('t.t', t::text, true);
  perform public.pagar_conta(a, k);
end $$;
-- outro casal não mexe em nada
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000009c","role":"authenticated"}', true);
select public.criar_household('Casal J');
do $$ declare ok int := 0; a uuid := current_setting('t.a')::uuid; k uuid := current_setting('t.k')::uuid; begin
  begin perform public.trocar_pagador(a, auth.uid()); ok := ok + 1; exception when others then null; end;
  begin perform public.desfazer_varias(jsonb_build_array(jsonb_build_object('id', a)), '[]'); ok := ok + 1; exception when others then null; end;
  begin perform public.desfazer_varias('[]', jsonb_build_array(jsonb_build_object('cartao', current_setting('t.cart'), 'competencia', current_date))); ok := ok + 1; exception when others then null; end;
  begin perform public.lancar_por(auth.uid(), k, 'entrada', 1, current_date, 'x', null); ok := ok + 1; exception when others then null; end;
  begin perform public.editar_transferencia(current_setting('t.tr')::uuid, 1, current_date, 'x'); ok := ok + 1; exception when others then null; end;
  begin perform public.editar_lancamento_por(auth.uid(), current_setting('t.t')::uuid, k, 1, current_date, 'x', null); ok := ok + 1; exception when others then null; end;
  begin perform public.excluir_banco('cartao', current_setting('t.vazio')::uuid); ok := ok + 1; exception when others then null; end;
  if ok > 0 then raise exception 'FALHA: outro casal mexeu (%)', ok; end if;
end $$;
reset role;
