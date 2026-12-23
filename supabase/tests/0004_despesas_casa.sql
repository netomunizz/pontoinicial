-- Testes das despesas da casa (critério 7: sem duplicar gasto). Desfeito no fim.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"B"}');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
select set_config('teste.codigo', (select codigo_convite from public.households), true);
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta A', 'corrente', 3000.00);
do $$ begin
  begin perform public.criar_despesa_casa('x', 10, '2027-01-10', 'igual', (select id from public.accounts where nome = 'Conta A'));
        raise exception 'FALHA: dividiu sem o par';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;

reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta B', 'corrente', 1000.00);
-- rendas: B ganha 1000 nos últimos 90 dias
select public.lancar((select id from public.accounts where nome = 'Conta B'), 'entrada', 1000.00, '2027-01-05', 'Salário');

reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.lancar((select id from public.accounts where nome = 'Conta A'), 'entrada', 3000.00, '2027-01-05', 'Salário');

do $$
declare ca uuid := (select id from public.accounts where nome = 'Conta A');
        cb uuid := (select id from public.accounts where nome = 'Conta B');
        ua text := '00000000-0000-4000-a000-00000000000a'; ub text := '00000000-0000-4000-a000-00000000000b';
        d uuid; cred numeric;
begin
  -- 50/50: aluguel 1000,01 pago por A → A 500,01 (resto fica com quem pagou), B 500,00
  d := public.criar_despesa_casa('Aluguel', 1000.01, '2027-01-10', 'igual', ca);
  if (select valor from public.shared_expense_shares where despesa_id = d and user_id = ub::uuid) <> 500.00 then raise exception 'FALHA: 50/50'; end if;
  if (select sum(valor) from public.shared_expense_shares where despesa_id = d) <> 1000.01 then raise exception 'FALHA: soma 50/50'; end if;
  -- gasto aparece UMA vez no financeiro
  if (select count(*) from public.transactions where descricao = 'Aluguel') <> 1 then raise exception 'FALHA: gasto duplicado'; end if;
  if (select sum(saldo) from public.saldos) <> 6999.99 then raise exception 'FALHA: consolidado %', (select sum(saldo) from public.saldos); end if;

  -- proporcional à renda: A 3000, B 1000 → 75% / 25%
  d := public.criar_despesa_casa('Mercado', 400.00, '2027-01-12', 'renda', ca);
  if (select valor from public.shared_expense_shares where despesa_id = d and user_id = ub::uuid) <> 100.00 then raise exception 'FALHA: proporcional'; end if;

  -- percentual e manual
  d := public.criar_despesa_casa('Internet', 100.00, '2027-01-12', 'percentual', ca, null, 1, null, jsonb_build_object(ua, 60, ub, 40));
  if (select valor from public.shared_expense_shares where despesa_id = d and user_id = ub::uuid) <> 40.00 then raise exception 'FALHA: percentual'; end if;
  begin perform public.criar_despesa_casa('x', 100, '2027-01-12', 'percentual', ca, null, 1, null, jsonb_build_object(ua, 60, ub, 30));
        raise exception 'FALHA: aceitou percentual que não soma 100';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  d := public.criar_despesa_casa('Farmácia', 90.00, '2027-01-12', 'manual', ca, null, 1, null, jsonb_build_object(ua, 20, ub, 70));
  begin perform public.criar_despesa_casa('x', 90, '2027-01-12', 'manual', ca, null, 1, null, jsonb_build_object(ua, 20, ub, 60));
        raise exception 'FALHA: manual que não soma o total';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;

  -- B deve a A: 500 + 100 + 40 + 70 = 710
  select credito into cred from public.saldo_casal where user_id = ua::uuid;
  if cred <> 710.00 then raise exception 'FALHA: saldo do casal %', cred; end if;
  if (select credito from public.saldo_casal where user_id = ub::uuid) <> -710.00 then raise exception 'FALHA: saldo espelhado'; end if;

  -- estorno direto do lançamento é bloqueado; pela aba Casa funciona e some do saldo do casal
  begin perform public.estornar((select transacao_id from public.shared_expenses where descricao = 'Farmácia'));
        raise exception 'FALHA: estorno direto de despesa da casa';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  perform public.estornar_despesa_casa((select id from public.shared_expenses where descricao = 'Farmácia'));
  if (select credito from public.saldo_casal where user_id = ua::uuid) <> 640.00 then raise exception 'FALHA: estorno da despesa da casa'; end if;
end $$;

-- B acerta 640 com A: transferência, não vira receita, zera o saldo do casal
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.acertar((select id from public.accounts where nome = 'Conta B'), (select id from public.accounts where nome = 'Conta A'), 640.00, '2027-01-20');
  if exists (select 1 from public.saldo_casal where credito <> 0) then raise exception 'FALHA: acerto não zerou'; end if;
  if (select sum(valor) from public.transactions where tipo = 'entrada' and estornado_em is null) <> 4000.00 then raise exception 'FALHA: acerto virou receita'; end if;
  begin perform public.estornar_despesa_casa((select id from public.shared_expenses where descricao = 'Aluguel'));
        raise exception 'FALHA: B estornou despesa paga por A';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
reset role;
