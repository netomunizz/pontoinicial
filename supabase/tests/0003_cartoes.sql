-- Testes de cartões (critério 8 e regra anti-dupla-despesa). Desfeito no fim.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"B"}');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
select set_config('teste.codigo', (select codigo_convite from public.households), true);
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta A', 'corrente', 5000.00);
-- fecha dia 5, vence dia 12
insert into public.credit_cards (nome, limite, dia_fechamento, dia_vencimento) values ('Roxinho', 3000.00, 5, 12);

do $$
declare k uuid := (select id from public.credit_cards);
        a uuid := (select id from public.accounts where nome = 'Conta A');
        cat uuid := (select id from public.categories where tipo = 'despesa' and nome = 'Compras');
        compra uuid;
begin
  -- nunca aceita número de cartão (com ou sem espaços); nomes normais passam
  begin insert into public.credit_cards (nome, dia_fechamento, dia_vencimento) values ('5502 0912 3456 7890', 1, 10);
        raise exception 'FALHA: aceitou número no nome';
  exception when check_violation then null; end;
  begin insert into public.credit_cards (nome, dia_fechamento, dia_vencimento) values ('Cartão 5502091234567890', 1, 10);
        raise exception 'FALHA: aceitou número no nome';
  exception when check_violation then null; end;

  -- 1200 em 6x = 6 parcelas de 200; compra dia 10 (após fechar dia 5) cai na fatura que vence em 12/02
  compra := public.comprar_cartao(k, 'Geladeira', 1200.00, 6, '2027-01-10', cat);
  if (select count(*) from public.installments where compra_id = compra) <> 6 then raise exception 'FALHA: nº de parcelas'; end if;
  if exists (select 1 from public.installments where compra_id = compra and valor <> 200.00) then raise exception 'FALHA: valor das parcelas'; end if;
  if (select min(competencia) from public.installments where compra_id = compra) <> '2027-02-01' then raise exception 'FALHA: 1ª fatura'; end if;
  if (select max(competencia) from public.installments where compra_id = compra) <> '2027-07-01' then raise exception 'FALHA: última fatura'; end if;

  -- 100 em 3x: soma bate exatamente (33,34 + 33,33 + 33,33)
  perform public.comprar_cartao(k, 'Livro', 100.00, 3, '2027-01-03', cat);  -- antes de fechar: fatura de 12/01
  if (select sum(valor) from public.installments i join public.card_purchases p on p.id = i.compra_id where p.descricao = 'Livro') <> 100.00 then
    raise exception 'FALHA: arredondamento das parcelas'; end if;
  if (select min(competencia) from public.installments i join public.card_purchases p on p.id = i.compra_id where p.descricao = 'Livro') <> '2027-01-01' then
    raise exception 'FALHA: compra antes do fechamento'; end if;

  -- limite: 3000 - 1300 = 1700
  if (select disponivel from public.limites) <> 1700.00 then raise exception 'FALHA: limite disponível %', (select disponivel from public.limites); end if;

  -- pagar fatura de fevereiro (200 + 33,33): sai da conta, NÃO vira despesa
  perform public.pagar_fatura(k, '2027-02-01', a, null, '2027-02-12');
  if (select saldo from public.saldos where nome = 'Conta A') <> 4766.67 then raise exception 'FALHA: saldo após fatura %', (select saldo from public.saldos where nome = 'Conta A'); end if;
  if exists (select 1 from public.transactions where tipo = 'saida') then raise exception 'FALHA: fatura virou despesa'; end if;
  if (select restante from public.faturas where competencia = '2027-02-01') <> 0 then raise exception 'FALHA: fatura não quitada'; end if;
  if (select disponivel from public.limites) <> 1933.33 then raise exception 'FALHA: limite após pagamento'; end if;
  begin perform public.pagar_fatura(k, '2027-02-01', a, 1, '2027-02-12'); raise exception 'FALHA: pagou além do devido';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;

  -- estornar compra libera o limite das parcelas futuras
  begin perform public.estornar_compra((select id from public.card_purchases where descricao = 'Livro')); raise exception 'FALHA: apagou compra de fatura paga';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  perform public.desfazer_fatura(k, '2027-02-01');
  perform public.estornar_compra((select id from public.card_purchases where descricao = 'Livro'));
  if (select disponivel from public.limites) <> 1800.00 then raise exception 'FALHA: estorno de compra %', (select disponivel from public.limites); end if;
  -- nome normal com ano continua aceito
  insert into public.credit_cards (nome, dia_fechamento, dia_vencimento) values ('Nubank 2027', 1, 10);
end $$;

-- B vê o cartão mas não compra nele
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
do $$ begin
  if (select count(*) from public.limites) <> 2 then raise exception 'FALHA: B não vê o cartão'; end if;
  -- cartões são do casal (0009): B compra e desfaz no cartão que A cadastrou
  perform public.estornar_compra(public.comprar_cartao((select id from public.credit_cards where nome = 'Roxinho'), 'x', 10, 1, '2027-01-10'));
  begin insert into public.installments (household_id, compra_id, cartao_id, numero, valor, competencia)
        select household_id, compra_id, cartao_id, 99, 1, competencia from public.installments limit 1;
        raise exception 'FALHA: insert direto em parcelas';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
