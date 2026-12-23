-- Testes da 0007: meu x casal, favoritos, marcar pago, cartão sem dias, dívidas, agenda, estudos, treino, peso.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"B"}');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
select set_config('teste.codigo', (select codigo_convite from public.households), true);
insert into public.accounts (nome, tipo, saldo_inicial) values ('Privada A', 'corrente', 100.00);
insert into public.accounts (nome, tipo, saldo_inicial, compartilhada) values ('Conjunta', 'corrente', 500.00, true);
insert into public.credit_cards (nome, instituicao, bandeira, compartilhada) values ('Nubank', 'Nubank', 'mastercard', true);
insert into public.agenda (tipo, titulo, dia) values ('lembrete', 'Privado de A', current_date);
insert into public.agenda (tipo, titulo, dia, compartilhado) values ('data', 'Aniversário de casamento', current_date + 10, true);
insert into public.workout_plans (nome, dias) values ('Treino A', '{1,3,5}');
insert into public.workout_exercises (ficha_id, nome, series, repeticoes, carga) select id, 'Supino', 4, '10', '30kg' from public.workout_plans;
insert into public.study_subjects (nome) values ('Matemática');
insert into public.study_topics (materia_id, nome) select id, 'Frações' from public.study_subjects;

do $$
declare n int; conj uuid := (select id from public.accounts where nome = 'Conjunta');
        nub uuid := (select id from public.credit_cards where nome = 'Nubank');
        b uuid; d uuid;
begin
  -- favoritos semeados ao criar o casal
  select count(*) into n from public.favoritos;
  if n <> 11 then raise exception 'FALHA: favoritos semeados = %', n; end if;
  if not exists (select 1 from public.favoritos f join public.categories c on c.id = f.categoria_id where f.nome = 'Internet – FBNet' and c.nome = 'Internet') then
    raise exception 'FALHA: favorito sem categoria'; end if;
  -- cartão sem dias: compra recusada até informar
  begin perform public.comprar_cartao(nub, 'Mercado', 120.00, 1, current_date); raise exception 'FALHA: comprou sem dias';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  update public.credit_cards set dia_fechamento = 3, dia_vencimento = 10 where id = nub;
  perform public.comprar_cartao(nub, 'Mercado', 120.00, 1, current_date);
  -- marcar pago sem conta e desfazer
  b := public.criar_conta_pagar('Luz – Coelba', 180.00, current_date, null, true);
  perform public.pagar_conta(b);
  if (select status from public.bills where id = b) <> 'paga' or (select transacao_id from public.bills where id = b) is not null then
    raise exception 'FALHA: marcar pago sem conta'; end if;
  if (select saldo from public.saldos where conta_id = conj) <> 500.00 then raise exception 'FALHA: marcar pago mexeu no saldo'; end if;
  perform public.desfazer_pagamento(b);
  if (select status from public.bills where id = b) <> 'pendente' then raise exception 'FALHA: desfazer marcação'; end if;
  -- dívida: 3 parcelas de 100 viram contas a pagar
  d := public.criar_divida('emprestimo', 'Empréstimo banco', 'Banco X', 100.00, 3, current_date, true, 250.00, conj);
  perform public.gerar_contas((current_date + interval '6 months')::date);
  select count(*) into n from public.bills where recorrencia_id = (select recorrencia_id from public.debts where id = d);
  if n <> 3 then raise exception 'FALHA: parcelas da dívida = %', n; end if;
  if (select restante from public.dividas where id = d) <> 300.00 then raise exception 'FALHA: restante da dívida'; end if;
  if (select saldo from public.saldos where conta_id = conj) <> 750.00 then raise exception 'FALHA: empréstimo recebido'; end if;
  perform public.pagar_conta((select id from public.bills where recorrencia_id = (select recorrencia_id from public.debts where id = d) order by vencimento limit 1), conj);
  if (select restante from public.dividas where id = d) <> 200.00 or (select pagas from public.dividas where id = d) <> 1 then raise exception 'FALHA: parcela paga'; end if;
  -- empréstimo recebido não é renda de trabalho, mas é entrada categorizada como Empréstimo
  if not exists (select 1 from public.transactions t join public.categories c on c.id = t.categoria_id where c.nome = 'Empréstimo' and t.valor = 250.00) then
    raise exception 'FALHA: categoria do empréstimo'; end if;
end $$;

-- perfil: dados de saúde
update public.profiles set altura_cm = 175, peso_inicial = 82.5, peso_meta = 76, frequencia_peso_dias = 7, configurado = true where id = auth.uid();
insert into public.body_metrics (dia, peso_kg) values (current_date, 82.5);

reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));

do $$
declare n int; conj uuid := (select id from public.accounts where nome = 'Conjunta');
        priv uuid := (select id from public.accounts where nome = 'Privada A');
        nub uuid := (select id from public.credit_cards where nome = 'Nubank');
        cat uuid := (select id from public.categories where tipo = 'despesa' and nome = 'Internet');
begin
  -- B lança na conta do casal e no cartão do casal; não na conta privada de A
  perform public.lancar(conj, 'saida', 99.90, current_date, 'Internet – FBNet', cat);
  perform public.comprar_cartao(nub, 'Farmácia', 50.00, 1, current_date);
  -- desde a 0009 não existe conta privada: tudo é do casal
  perform public.estornar(public.lancar(priv, 'saida', 10.00, current_date, 'x', cat));
  -- B pode marcar como paga uma conta do casal
  perform public.pagar_conta((select id from public.bills where descricao = 'Luz – Coelba'));
  -- B vê tudo de A (treino, estudos, peso, agenda)
  if (select count(*) from public.workout_exercises) <> 1 or (select count(*) from public.study_topics) <> 1
     or (select count(*) from public.body_metrics) <> 1 or (select count(*) from public.agenda) <> 2 then
    raise exception 'FALHA: B não vê dados do casal'; end if;
  -- B edita a data do casal, mas não o lembrete privado de A
  update public.agenda set titulo = 'Bodas' where compartilhado;
  update public.agenda set titulo = 'hack' where not compartilhado;
  if (select titulo from public.agenda where not compartilhado) <> 'Privado de A' then raise exception 'FALHA: B editou lembrete privado'; end if;
  if (select titulo from public.agenda where compartilhado) <> 'Bodas' then raise exception 'FALHA: B não editou data do casal'; end if;
  -- B não mexe em treino/estudo/peso de A
  update public.study_topics set estudado_em = current_date;
  delete from public.body_metrics;
  if (select estudado_em from public.study_topics) is not null or (select count(*) from public.body_metrics) <> 1 then
    raise exception 'FALHA: B alterou dados pessoais de A'; end if;
  begin insert into public.body_metrics (user_id, dia, peso_kg) values ('00000000-0000-4000-a000-00000000000a', current_date - 1, 70);
    raise exception 'FALHA: B inseriu peso em nome de A';
  exception when insufficient_privilege then null; end;
  begin insert into public.agenda (user_id, tipo, titulo, dia, compartilhado) values ('00000000-0000-4000-a000-00000000000a', 'lembrete', 'x', current_date, true);
    raise exception 'FALHA: B criou lembrete em nome de A';
  exception when insufficient_privilege then null; end;
  -- B marca o próprio treino
  insert into public.workout_plans (nome) values ('Treino B');
  insert into public.workout_sessions (ficha_id, dia, feitos, concluido) select id, current_date, '{}', true from public.workout_plans where nome = 'Treino B';
  insert into public.study_subjects (nome) values ('Inglês');
  insert into public.study_sessions (materia_id, dia, minutos) select id, current_date, 45 from public.study_subjects where nome = 'Inglês';
  -- B não consegue criar dívida/escrever direto em debts
  begin insert into public.debts (household_id, user_id, tipo, descricao, valor_parcela, parcelas, primeiro_vencimento, recorrencia_id)
    values (gen_random_uuid(), auth.uid(), 'divida', 'x', 1, 1, current_date, gen_random_uuid()); raise exception 'FALHA: insert direto em debts';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform 1 from public.agenda; raise exception 'FALHA: anon leu agenda';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- fatura marcada como paga sem conta, e desfeita
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
do $$
declare nub uuid := (select id from public.credit_cards where nome = 'Nubank'); comp date; tot numeric;
begin
  select competencia, total into comp, tot from public.faturas where cartao_id = nub and total > 0 order by competencia limit 1;
  if tot <> 170.00 then raise exception 'FALHA: total da fatura = %', tot; end if;
  perform public.pagar_fatura(nub, comp, null);
  if (select restante from public.faturas where cartao_id = nub and competencia = comp) <> 0 then raise exception 'FALHA: marcar fatura paga'; end if;
  perform public.desfazer_fatura(nub, comp);
  if (select restante from public.faturas where cartao_id = nub and competencia = comp) <> 170.00 then raise exception 'FALHA: desfazer fatura'; end if;
  -- pagar com conta e desfazer estorna a saída
  perform public.pagar_fatura(nub, comp, (select id from public.accounts where nome = 'Conjunta'));
  perform public.desfazer_fatura(nub, comp);
  if exists (select 1 from public.transactions where tipo = 'fatura' and estornado_em is null) then raise exception 'FALHA: desfazer não estornou'; end if;
end $$;
reset role;
