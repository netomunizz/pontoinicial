-- Testes da 0009: finanças só do casal + responsável, categorias em grupos,
-- check-in com tipo de treino/cardio/refeição livre, estudo com cronômetro e matéria dos dois.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"B"}'),
 ('00000000-0000-4000-a000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c@exemplo.invalid', '{"nome":"C"}');

-- C tem o próprio casal (para provar que não vira responsável no casal de A)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Outro');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
select set_config('teste.codigo', (select codigo_convite from public.households), true);
insert into public.accounts (nome, tipo, saldo_inicial, compartilhada) values ('Banco do Brasil', 'corrente', 1000.00, false);
insert into public.credit_cards (nome, dia_fechamento, dia_vencimento, compartilhada) values ('Digio', 3, 10, false);
insert into public.study_subjects (nome) values ('Inglês A');
insert into public.study_subjects (nome, compartilhada) values ('Bíblia', true);
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));

do $$
declare a uuid := '00000000-0000-4000-a000-00000000000a';
        b uuid := '00000000-0000-4000-a000-00000000000b';
        conta uuid := (select id from public.accounts where nome = 'Banco do Brasil');
        cartao uuid := (select id from public.credit_cards where nome = 'Digio');
        moradia uuid := (select id from public.categories where tipo = 'despesa' and nome = 'Moradia e Higiene');
        transporte uuid := (select id from public.categories where tipo = 'despesa' and nome = 'Veículo');
        agua uuid := (select id from public.categories where tipo = 'despesa' and nome = 'Água');
        sal uuid := (select id from public.categories where tipo = 'receita' and nome = 'Salário');
        t uuid; tr uuid; compra uuid; rec uuid; n int;
begin
  -- tudo é do casal, mesmo pedindo "só meu"
  if not (select compartilhada from public.accounts where id = conta) then raise exception 'FALHA: conta ficou privada'; end if;
  if not (select compartilhada from public.credit_cards where id = cartao) then raise exception 'FALHA: cartão ficou privado'; end if;
  update public.accounts set compartilhada = false where id = conta;
  if not (select compartilhada from public.accounts where id = conta) then raise exception 'FALHA: conta virou privada'; end if;

  -- categorias em grupos
  if (select pai_id from public.categories where id = agua) is distinct from moradia then raise exception 'FALHA: Água fora de Moradia'; end if;
  if (select pai_id from public.categories where tipo = 'despesa' and nome = 'Seguro veicular') is distinct from transporte then raise exception 'FALHA: Seguro veicular fora de Veículo'; end if;
  if exists (select 1 from public.categories where nome in ('Seguros', 'Veículos')) then raise exception 'FALHA: sobrou categoria antiga'; end if;
  select count(*) into n from public.categories where pai_id = moradia;
  if n < 6 then raise exception 'FALHA: Moradia com poucas subcategorias (%)', n; end if;
  if not exists (select 1 from public.favoritos f join public.categories c on c.id = f.categoria_id where f.nome = 'Seguro veicular – Protege' and c.nome = 'Seguro veicular') then
    raise exception 'FALHA: atalho do seguro'; end if;
  begin update public.categories set pai_id = transporte where id = moradia; raise exception 'FALHA: grupo virou subcategoria';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin insert into public.categories (tipo, nome, pai_id) values ('despesa', 'Neto de Moradia', agua); raise exception 'FALHA: 3 níveis';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin insert into public.categories (tipo, nome, pai_id) values ('receita', 'Mistura', moradia); raise exception 'FALHA: receita dentro de despesa';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  insert into public.categories (tipo, nome, pai_id) values ('despesa', 'Jardim', moradia);

  -- responsável: padrão é quem lançou; pode ser trocado para alguém do casal
  t := public.lancar(conta, 'saida', 120.00, current_date, 'Conta de água', agua);
  if (select responsavel_id from public.transactions where id = t) <> b then raise exception 'FALHA: responsável padrão'; end if;
  perform public.definir_responsavel('lancamento', t, a);
  if (select responsavel_id from public.transactions where id = t) <> a then raise exception 'FALHA: trocar responsável'; end if;
  begin perform public.definir_responsavel('lancamento', t, '00000000-0000-4000-a000-00000000000c'); raise exception 'FALHA: responsável de fora';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  if (select saldo from public.saldos where conta_id = conta) <> 880.00 then raise exception 'FALHA: saldo após pagar'; end if;

  -- transferência: os dois lados mudam juntos
  insert into public.accounts (nome, tipo) values ('Banco Nubank', 'corrente');
  tr := public.transferir(conta, (select id from public.accounts where nome = 'Banco Nubank'), 50.00, current_date, 'Pix');
  perform public.definir_responsavel('lancamento', tr, a);
  select count(*) into n from public.transactions where transferencia_id = tr and responsavel_id = a;
  if n <> 2 then raise exception 'FALHA: responsável da transferência (%)', n; end if;

  -- compra no cartão
  compra := public.comprar_cartao(cartao, 'Revisão', 300.00, 3, current_date);
  perform public.definir_responsavel('compra', compra, a);
  if (select responsavel_id from public.card_purchases where id = compra) <> a then raise exception 'FALHA: responsável da compra'; end if;

  -- recorrência: contas geradas herdam o responsável; trocar muda as pendentes
  rec := public.criar_recorrencia('Aluguel', 1500.00, 5, current_date, 'mensal', null, null, false);
  perform public.definir_responsavel('recorrencia', rec, a);
  perform public.gerar_contas((current_date + 70)::date);
  select count(*) into n from public.bills where recorrencia_id = rec and responsavel_id <> a;
  if n <> 0 then raise exception 'FALHA: contas sem o responsável da recorrência'; end if;
  if not (select bool_and(compartilhada) from public.bills) then raise exception 'FALHA: conta a pagar privada'; end if;

  -- B desfaz o que A (responsável) pagou
  perform public.estornar(t);
  if (select saldo from public.saldos where conta_id = conta) <> 950.00 then raise exception 'FALHA: estorno pelo par'; end if;

  -- check-in: tipo de treino, cardio e refeição livre
  insert into public.daily_checkins (dia, treino, treino_tipo, cardio, cardio_tipo, dieta)
  values (current_date, true, 'Peito e Tríceps', true, 'Futevôlei', 'livre');
  begin insert into public.daily_checkins (dia, dieta) values (current_date - 1, 'jejum'); raise exception 'FALHA: dieta inválida';
  exception when check_violation then null; end;

  -- estudos: matéria dos dois aceita assunto do par; matéria só de A não
  insert into public.study_topics (materia_id, nome) values ((select id from public.study_subjects where nome = 'Bíblia'), 'Salmos');
  begin insert into public.study_topics (materia_id, nome) values ((select id from public.study_subjects where nome = 'Inglês A'), 'x');
        raise exception 'FALHA: B mexeu na matéria só de A';
  exception when insufficient_privilege then null; end;
  -- cronômetro: só um estudo aberto por pessoa
  insert into public.study_sessions (materia_id, dia, inicio) values ((select id from public.study_subjects where nome = 'Bíblia'), current_date, now() - interval '40 minutes');
  begin insert into public.study_sessions (materia_id, dia, inicio) values ((select id from public.study_subjects where nome = 'Bíblia'), current_date, now());
        raise exception 'FALHA: dois cronômetros abertos';
  exception when unique_violation then null; end;
  begin insert into public.study_sessions (materia_id, dia) values ((select id from public.study_subjects where nome = 'Bíblia'), current_date);
        raise exception 'FALHA: estudo sem tempo';
  exception when check_violation then null; end;
  update public.study_sessions set minutos = 40 where minutos is null;
  if (select minutos from public.study_sessions where user_id = b) <> 40 then raise exception 'FALHA: terminar estudo'; end if;
end $$;

-- anônimo não troca responsável
reset role;
set local role anon;
do $$ begin
  begin perform public.definir_responsavel('lancamento', gen_random_uuid(), gen_random_uuid()); raise exception 'FALHA: anon executou definir_responsavel';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
