insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000aa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-i1@exemplo.invalid', '{"nome":"I1"}'),
 ('00000000-0000-4000-a000-0000000000ab', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-i2@exemplo.invalid', '{"nome":"I2"}'),
 ('00000000-0000-4000-a000-0000000000ac', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-i3@exemplo.invalid', '{"nome":"I3"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000aa","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal K');
reset role;
insert into public.household_members (household_id, user_id) select household_id, '00000000-0000-4000-a000-0000000000ab' from public.household_members where user_id = '00000000-0000-4000-a000-0000000000aa';
set local role authenticated;
do $$ declare eu uuid := auth.uid(); par uuid := '00000000-0000-4000-a000-0000000000ab'; k uuid; cart uuid; m uuid; b uuid; d uuid; falhou boolean; antes int; ruim int;
begin
  insert into public.accounts (nome, tipo, saldo_inicial) values ('Banco K', 'corrente', 500) returning id into k;
  insert into public.credit_cards (household_id, user_id, nome, dia_fechamento, dia_vencimento) values (privado.meu_household(), eu, 'Cartao K', 3, 10) returning id into cart;
  insert into public.categories (nome, tipo) values ('Moto K', 'despesa') returning id into m;
  insert into public.categories (nome, tipo) values ('Bolo K', 'despesa') returning id into b;
  d := public.lancar_dividido(eu, 'saida', k, 100, current_date, jsonb_build_array(jsonb_build_object('descricao', 'Moto', 'valor', 50, 'categoria', m), jsonb_build_object('descricao', 'Bolo', 'valor', 50, 'categoria', b)));
  if (select saldo from public.saldos where conta_id = k) <> 400 or (select count(distinct categoria_id) from public.transactions where divisao_id = d) <> 2 then raise exception 'FALHA: dividir à vista'; end if;
  -- soma errada: nada fica gravado
  select count(*) into antes from public.transactions;
  falhou := false; begin perform public.lancar_dividido(eu, 'saida', k, 100, current_date, '[{"descricao":"a","valor":50},{"descricao":"b","valor":40}]'); exception when others then falhou := true; end;
  if not falhou or (select count(*) from public.transactions) <> antes then raise exception 'FALHA: aceitou soma errada'; end if;
  perform public.estornar_divisao(d);
  if (select saldo from public.saldos where conta_id = k) <> 500 then raise exception 'FALHA: apagar a compra inteira'; end if;

  -- cartão parcelado: cada mês igual ao de uma compra única do mesmo valor
  d := public.lancar_dividido(par, 'cartao', cart, 100, current_date, '[{"descricao":"a","valor":50},{"descricao":"b","valor":30.01},{"descricao":"c","valor":19.99}]', 7);
  perform public.comprar_cartao(cart, 'Unica', 100, 7, current_date, null);
  select count(*) into ruim from (select i.numero, sum(i.valor) filter (where c.divisao_id = d) as partes, sum(i.valor) filter (where c.descricao = 'Unica') as unica
    from public.installments i join public.card_purchases c on c.id = i.compra_id group by 1) x where partes is distinct from unica;
  if ruim > 0 then raise exception 'FALHA: parcelas não batem em % meses', ruim; end if;
  if exists (select 1 from public.card_purchases c where c.divisao_id = d and (c.responsavel_id <> par or c.valor_total <> (select sum(valor) from public.installments where compra_id = c.id))) then raise exception 'FALHA: parte do cartão'; end if;
  perform public.pagar_fatura(cart, (select min(competencia) from public.installments), k);
  falhou := false; begin perform public.estornar_divisao(d); exception when others then falhou := true; end;
  if not falhou or exists (select 1 from public.card_purchases where divisao_id = d and estornado_em is not null) then raise exception 'FALHA: apagou compra de fatura paga'; end if;
  falhou := false; begin perform public.lancar_dividido(gen_random_uuid(), 'saida', k, 2, current_date, '[{"descricao":"a","valor":1},{"descricao":"b","valor":1}]'); exception when others then falhou := true; end;
  if not falhou then raise exception 'FALHA: pessoa de fora do casal'; end if;
  d := public.lancar_dividido(eu, 'saida', k, 2, current_date, '[{"descricao":"a","valor":1},{"descricao":"b","valor":1}]');
  perform set_config('t.d', d::text, true); perform set_config('t.k', k::text, true);
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000ac","role":"authenticated"}', true);
select public.criar_household('Casal L');
do $$ declare ok int := 0; begin
  begin perform public.estornar_divisao(current_setting('t.d')::uuid); ok := ok + 1; exception when others then null; end;
  begin perform public.lancar_dividido(auth.uid(), 'saida', current_setting('t.k')::uuid, 2, current_date, '[{"descricao":"a","valor":1},{"descricao":"b","valor":1}]'); ok := ok + 1; exception when others then null; end;
  if ok > 0 then raise exception 'FALHA: outro casal mexeu (%)', ok; end if;
end $$;
reset role;
