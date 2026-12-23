-- Testes do financeiro (critérios de aceitação 4–9). Transação desfeita no fim.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"B"}');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
select set_config('teste.codigo', (select codigo_convite from public.households), true);
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta A', 'corrente', 1000.00);

reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta B', 'corrente', 1000.00);

do $$
declare a uuid := (select id from public.accounts where nome = 'Conta A');
        b uuid := (select id from public.accounts where nome = 'Conta B');
        cat uuid := (select id from public.categories where tipo = 'despesa' and nome = 'Moradia');
        sal uuid := (select id from public.categories where tipo = 'receita' and nome = 'Salário');
        t uuid; r uuid; n int;
begin
  -- 4) dois saldos de 1000 = 2000 consolidado
  if (select sum(saldo) from public.saldos) <> 2000.00 then raise exception 'FALHA: consolidado inicial'; end if;
  if (select count(*) from public.categories) < 21 or not exists (select 1 from public.categories where nome = 'Internet') then raise exception 'FALHA: categorias iniciais'; end if;

  -- 5) entrada e saída atualizam o saldo (centavos exatos)
  perform public.lancar(b, 'entrada', 0.10, '2027-01-05', 'Pix', sal);
  perform public.lancar(b, 'entrada', 0.20, '2027-01-05', 'Pix', sal);
  perform public.lancar(b, 'saida', 150.35, '2027-01-06', 'Mercado', cat);
  if (select saldo from public.saldos where conta_id = b) <> 849.95 then raise exception 'FALHA: saldo após lançamentos'; end if;

  -- 6) transferência não cria receita nem muda o consolidado
  t := public.transferir(b, a, 300.00, '2027-01-07');
  if (select saldo from public.saldos where conta_id = a) <> 1300.00 then raise exception 'FALHA: destino da transferência'; end if;
  if (select sum(saldo) from public.saldos) <> 1849.95 then raise exception 'FALHA: transferência alterou consolidado'; end if;
  if (select coalesce(sum(valor), 0) from public.transactions where tipo = 'entrada' and estornado_em is null) <> 0.30 then
    raise exception 'FALHA: transferência contou como receita'; end if;

  -- estorno da transferência desfaz os dois lados
  perform public.estornar((select id from public.transactions where transferencia_id = t and valor < 0));
  if (select saldo from public.saldos where conta_id = a) <> 1000.00 then raise exception 'FALHA: estorno da transferência'; end if;

  -- finanças são do casal (0009): B lança e desfaz na conta de A; mas não escreve direto na tabela
  perform public.estornar(public.lancar(a, 'saida', 1, '2027-01-07', 'x', cat));
  begin insert into public.transactions (household_id, user_id, conta_id, tipo, valor, dia, descricao)
        values (privado.meu_household(), auth.uid(), b, 'entrada', 999, '2027-01-07', 'x');
        raise exception 'FALHA: insert direto em transactions';
  exception when insufficient_privilege then null; end;
  begin update public.accounts set saldo_inicial = 9999 where id = b; raise exception 'FALHA: editou saldo inicial';
  exception when insufficient_privilege then null; end;
  begin perform public.lancar(b, 'saida', 1.005, '2027-01-07', 'x', cat); raise exception 'FALHA: aceitou 3 casas';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;

  -- 9) recorrência: dia 31 vira 28/02; gerar de novo não duplica
  r := public.criar_recorrencia('Aluguel', 1200.00, 31, '2027-01-01', 'mensal', cat);
  n := public.gerar_contas('2027-03-31');
  if n <> 3 then raise exception 'FALHA: gerou % contas, esperado 3', n; end if;
  if not exists (select 1 from public.bills where vencimento = '2027-02-28') then raise exception 'FALHA: fevereiro'; end if;
  if public.gerar_contas('2027-03-31') <> 0 then raise exception 'FALHA: duplicou contas'; end if;

  -- 7) pagar conta gera UMA saída; desfazer devolve o saldo
  perform public.pagar_conta((select id from public.bills where vencimento = '2027-01-31'), b, '2027-01-30');
  if (select saldo from public.saldos where conta_id = b) <> -350.05 then raise exception 'FALHA: pagamento de conta'; end if;
  if (select count(*) from public.transactions where descricao = 'Aluguel') <> 1 then raise exception 'FALHA: despesa duplicada'; end if;
  begin perform public.estornar((select id from public.transactions where descricao = 'Aluguel'));
        raise exception 'FALHA: estornou lançamento de conta paga';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  perform public.desfazer_pagamento((select id from public.bills where vencimento = '2027-01-31'));
  if (select saldo from public.saldos where conta_id = b) <> 849.95 then raise exception 'FALHA: desfazer pagamento'; end if;

  -- histórico: nada foi apagado
  if (select count(*) from public.audit_logs where tabela = 'transactions') < 6 then raise exception 'FALHA: auditoria financeira'; end if;
end $$;

-- visitante não vê saldos
reset role;
set local role anon;
do $$ begin
  begin perform 1 from public.saldos; raise exception 'FALHA: anon leu saldos';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
