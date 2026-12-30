insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c1@exemplo.invalid', '{"nome":"C1"}'),
 ('00000000-0000-4000-a000-0000000000c2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c2@exemplo.invalid', '{"nome":"C2"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal J');
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta J', 'corrente', 1000);
insert into public.credit_cards (nome, limite, dia_fechamento, dia_vencimento) values ('Azul', 3000, 5, 12);
select set_config('t.cartao', (select id::text from public.credit_cards), true);
do $$
declare k uuid := current_setting('t.cartao')::uuid; a uuid := (select id from public.accounts where nome = 'Conta J'); j numeric;
begin
  perform public.comprar_cartao(k, 'Mercado', 200, 1, '2027-01-03', null);
  begin perform public.pagar_fatura_juros(k, '2027-01-01', a, 150, '2027-01-20'); raise exception 'FALHA: aceitou pagar menos que a fatura';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
  j := public.pagar_fatura_juros(k, '2027-01-01', a, 215.40, '2027-01-20');
  if j <> 15.40 then raise exception 'FALHA: juros calculado %', j; end if;
  if (select restante from public.faturas where cartao_id = k and competencia = '2027-01-01') <> 0 then raise exception 'FALHA: fatura não quitou'; end if;
  if (select sum(valor) from public.transactions where conta_id = a and estornado_em is null) <> -215.40 then raise exception 'FALHA: saída da conta'; end if;
  if (select c.nome from public.transactions t join public.categories c on c.id = t.categoria_id where t.descricao like 'Juros%') <> 'Juros' then raise exception 'FALHA: categoria dos juros'; end if;
  perform public.desfazer_fatura(k, '2027-01-01');
  if exists (select 1 from public.transactions where conta_id = a and estornado_em is null) then raise exception 'FALHA: desfazer deixou os juros'; end if;
  -- sem juros: paga só a fatura
  if public.pagar_fatura_juros(k, '2027-01-01', a, 200, '2027-01-20') <> 0 or exists (select 1 from public.transactions where descricao like 'Juros%' and estornado_em is null) then raise exception 'FALHA: juros sem atraso'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c2","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Outro J');
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta K', 'corrente', 0);
do $$ begin
  begin perform public.pagar_fatura_juros(current_setting('t.cartao')::uuid, '2027-01-01', (select id from public.accounts where nome = 'Conta K'), 999, '2027-01-20'); raise exception 'FALHA: pagou cartão de outro casal';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
reset role;
select 'juros da fatura: ok';
