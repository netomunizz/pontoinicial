insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-f1@exemplo.invalid', '{"nome":"F1"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f1","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal F');
do $$ declare eu uuid := auth.uid(); k uuid; c1 uuid; c2 uuid; cp uuid; novo uuid; comp date; falhou boolean;
begin
  insert into public.accounts (nome, tipo, saldo_inicial) values ('Banco F', 'corrente', 1000) returning id into k;
  insert into public.credit_cards (household_id, user_id, nome, limite, dia_fechamento, dia_vencimento) values (privado.meu_household(), eu, 'Cartao F1', 5000, 3, 10) returning id into c1;
  insert into public.credit_cards (household_id, user_id, nome, limite, dia_fechamento, dia_vencimento) values (privado.meu_household(), eu, 'Cartao F2', 5000, 20, 28) returning id into c2;
  cp := public.comprar_por(eu, c1, 'Tenis', 300, 3, current_date, null);
  -- mesmo cartão: só edita
  novo := public.editar_compra_cartao(eu, cp, c1, 'Tenis azul', 300, 3, current_date, null);
  if novo <> cp or (select descricao from public.card_purchases where id = cp) <> 'Tenis azul' then raise exception 'FALHA: editar no mesmo cartão'; end if;
  -- outro cartão: sai do antigo e entra no novo com as parcelas
  novo := public.editar_compra_cartao(eu, cp, c2, 'Tenis azul', 300, 3, current_date, null);
  if novo = cp then raise exception 'FALHA: não criou no cartão novo'; end if;
  if (select estornado_em from public.card_purchases where id = cp) is null then raise exception 'FALHA: ficou no cartão antigo'; end if;
  if (select cartao_id from public.card_purchases where id = novo) <> c2 or (select count(*) from public.installments where compra_id = novo) <> 3 then raise exception 'FALHA: compra nova errada'; end if;
  -- fatura paga: não troca
  select min(competencia) into comp from public.installments where compra_id = novo;
  perform public.pagar_fatura(c2, comp, k, (select sum(valor) from public.installments where cartao_id = c2 and competencia = comp), current_date);
  falhou := false; begin perform public.editar_compra_cartao(eu, novo, c1, 'Tenis azul', 300, 3, current_date, null); exception when others then falhou := true; end;
  if not falhou then raise exception 'FALHA: trocou cartão de compra com fatura paga'; end if;
  if (select estornado_em from public.card_purchases where id = novo) is not null then raise exception 'FALHA: apagou a compra mesmo dando erro'; end if;
end $$;
reset role;
select 'trocar cartão: ok';
