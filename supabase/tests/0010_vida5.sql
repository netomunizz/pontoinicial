-- Testes da 0010: categorias do casal e fichas de treino.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"B"}'),
 ('00000000-0000-4000-a000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c@exemplo.invalid', '{"nome":"C"}');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Outro');
insert into public.fichas (nome) values ('Ficha do C');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
select set_config('teste.codigo', (select codigo_convite from public.households), true);

do $$
declare grupo uuid; f uuid; n int;
begin
  -- árvore nova de um casal novo
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.nome = 'Água') is distinct from 'Moradia e Higiene' then raise exception 'FALHA: Água – Embasa fora de Moradia e Higiene'; end if;
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.nome = 'YouTube Music') is distinct from 'Assinaturas' then raise exception 'FALHA: YouTube Music fora de Assinaturas'; end if;
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.nome = 'Seguro veicular') is distinct from 'Veículo' then raise exception 'FALHA: Seguro veicular fora de Veículo'; end if;
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.tipo = 'receita' and c.nome = 'Vendas Confeitaria') is distinct from 'Dinheiro' then raise exception 'FALHA: Confeitaria fora de Dinheiro'; end if;
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.nome = 'Gás') is distinct from 'Moradia e Higiene' then raise exception 'FALHA: Gás fora de Moradia'; end if;
  if exists (select 1 from public.categories where ativa and nome in ('Alimentação', 'Transporte', 'Moradia', 'Condomínio')) then raise exception 'FALHA: categoria antiga continua ativa'; end if;
  select count(*) into n from public.categories where ativa and pai_id is null and tipo = 'despesa';
  if n < 8 then raise exception 'FALHA: esperava 8+ grupos de gasto, veio %', n; end if;
  if not exists (select 1 from public.favoritos fa join public.categories c on c.id = fa.categoria_id where fa.nome = 'Hora extra' and c.nome = 'Hora extra') then raise exception 'FALHA: atalho Hora extra'; end if;

  -- fichas
  if exists (select 1 from public.fichas) then raise exception 'FALHA: A viu a ficha do outro casal'; end if;
  insert into public.fichas (nome) values ('Ficha 1') returning id into f;
  insert into public.workout_plans (nome, ordem, grupo_id) values ('Peito e Tríceps', 1, f), ('Costas e Bíceps', 2, f);
  begin insert into public.fichas (nome) values ('Ficha 2'); raise exception 'FALHA: duas fichas em uso';
  exception when unique_violation then null; end;
  update public.fichas set ativa = false where id = f;
  insert into public.fichas (nome) values ('Ficha 2');
  update public.fichas set ativa = false where nome = 'Ficha 2';
  update public.fichas set ativa = true where id = f;
  insert into public.daily_checkins (dia, treino, treino_tipo, ficha) values (current_date, true, 'Peito e Tríceps', 'Ficha 1');
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
do $$
declare f uuid := (select id from public.fichas where nome = 'Ficha 1'); n int;
begin
  if f is null then raise exception 'FALHA: B não vê a ficha de A (relatório do casal)'; end if;
  select count(*) into n from public.workout_plans where grupo_id = f;
  if n <> 2 then raise exception 'FALHA: B devia ver os 2 treinos de A'; end if;
  update public.fichas set nome = 'Hackeada' where id = f;
  if exists (select 1 from public.fichas where nome = 'Hackeada') then raise exception 'FALHA: B renomeou a ficha de A'; end if;
  delete from public.workout_plans where grupo_id = f;
  if (select count(*) from public.workout_plans where grupo_id = f) <> 2 then raise exception 'FALHA: B apagou treino de A'; end if;
  begin insert into public.workout_plans (nome, grupo_id) values ('Intruso', f); raise exception 'FALHA: B pôs treino na ficha de A';
  exception when insufficient_privilege then null; end;
  begin insert into public.fichas (user_id, nome) values ('00000000-0000-4000-a000-00000000000a', 'Falsa'); raise exception 'FALHA: B criou ficha em nome de A';
  exception when insufficient_privilege then null; end;
  insert into public.fichas (nome) values ('Ficha da B');
end $$;
reset role;

set local role anon;
do $$ begin
  begin perform 1 from public.fichas; raise exception 'FALHA: anon leu fichas';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- contas de valor variável
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r uuid; b uuid; outro uuid;
begin
  r := public.criar_recorrencia('Luz – Coelba', 1.00, 20, date '2027-01-01', 'mensal', null, date '2027-03-31', true, true);
  perform public.gerar_contas(date '2027-03-31');
  if (select count(*) from public.bills where recorrencia_id = r and variavel) <> 3 then raise exception 'FALHA: contas variáveis geradas'; end if;
  select id into b from public.bills where recorrencia_id = r order by vencimento limit 1;
  perform public.ajustar_valor_conta(b, 187.30);
  if (select valor from public.bills where id = b) <> 187.30 or (select variavel from public.bills where id = b) then raise exception 'FALHA: valor ajustado'; end if;
  begin perform public.ajustar_valor_conta(b, 0); raise exception 'FALHA: aceitou valor zero';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  perform public.pagar_conta(b, null);
  begin perform public.ajustar_valor_conta(b, 10); raise exception 'FALHA: mudou valor de conta paga';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin perform public.ajustar_valor_conta((select id from public.bills limit 1), 5); raise exception 'FALHA: C viu conta de outro casal';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  if exists (select 1 from public.bills where valor = 5) then raise exception 'FALHA: C mudou valor'; end if;
end $$;
reset role;
