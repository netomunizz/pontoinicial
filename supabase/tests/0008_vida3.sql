-- Testes da 0008: atalho Aluguel, exercícios do casal, cargas, editar lançamento e compra parcelada.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"B"}');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
select set_config('teste.codigo', (select codigo_convite from public.households), true);
insert into public.accounts (nome, tipo, saldo_inicial) values ('Conta A', 'corrente', 1000.00);
insert into public.credit_cards (nome, dia_fechamento, dia_vencimento) values ('Digio', 3, 10);
insert into public.exercise_loads (nome, dia, carga_kg, repeticoes) values ('Leg press', current_date - 7, 100, 10), ('Leg press', current_date, 120, 10);

do $$
declare conta uuid := (select id from public.accounts where nome = 'Conta A');
        cartao uuid := (select id from public.credit_cards where nome = 'Digio');
        alim uuid := (select id from public.categories where nome = 'Alimentação');
        veic uuid := (select id from public.categories where nome = 'Manutenção do veículo');
        sal uuid := (select id from public.categories where nome = 'Salário');
        t uuid; compra uuid; n int; b uuid;
begin
  -- atalho Aluguel – Moradia semeado com categoria
  if not exists (select 1 from public.favoritos f join public.categories c on c.id = f.categoria_id where f.nome = 'Aluguel – Moradia' and c.nome = 'Aluguel') then
    raise exception 'FALHA: atalho Aluguel'; end if;
  -- atalho pode ser editado e criado
  update public.favoritos set valor_sugerido = 1200.00 where nome = 'Aluguel – Moradia';
  if (select valor_sugerido from public.favoritos where nome = 'Aluguel – Moradia') <> 1200.00 then raise exception 'FALHA: editar atalho'; end if;
  insert into public.favoritos (nome, tipo, user_id) values ('Mercado', 'saida', null);
  -- exercícios semeados
  select count(*) into n from public.exercicios;
  if n < 25 or not exists (select 1 from public.exercicios where nome = 'Elevação lateral' and grupo = 'Ombros') then
    raise exception 'FALHA: exercícios semeados = %', n; end if;
  insert into public.exercicios (nome, grupo) values ('Remada unilateral', 'Costas');

  -- editar lançamento: valor, data, descrição e categoria
  t := public.lancar(conta, 'saida', 50.00, current_date, 'Lanche', alim);
  perform public.editar_lancamento(t, 35.50, current_date - 1, 'Lanche da tarde', alim);
  if (select valor from public.transactions where id = t) <> -35.50 or (select descricao from public.transactions where id = t) <> 'Lanche da tarde' then
    raise exception 'FALHA: editar lançamento'; end if;
  if (select saldo from public.saldos where conta_id = conta) <> 964.50 then raise exception 'FALHA: saldo após editar'; end if;
  -- categoria de receita numa saída: recusado
  begin perform public.editar_lancamento(t, 10.00, current_date, 'x', sal); raise exception 'FALHA: aceitou categoria errada';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  -- lançamento desfeito não edita
  perform public.estornar(t);
  begin perform public.editar_lancamento(t, 10.00, current_date, 'x', null); raise exception 'FALHA: editou desfeito';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  -- pagamento de conta não edita por aqui
  b := public.criar_conta_pagar('Internet', 100.00, current_date, null, false);
  t := public.pagar_conta(b, conta);
  begin perform public.editar_lancamento(t, 10.00, current_date, 'x', null); raise exception 'FALHA: editou pagamento de conta';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;

  -- compra parcelada: 3 x 170 = 510 em 3 meses seguidos
  compra := public.comprar_cartao(cartao, 'Revisão moto', 510.00, 3, current_date, veic);
  select count(distinct competencia) into n from public.installments where compra_id = compra;
  if n <> 3 then raise exception 'FALHA: parcelas em meses = %', n; end if;
  -- editar: vira 4 x 125,25 = 501, todas as parcelas refeitas
  perform public.editar_compra(compra, 'Revisão da moto', 501.00, 4, current_date, veic);
  select count(*) into n from public.installments where compra_id = compra;
  if n <> 4 or (select sum(valor) from public.installments where compra_id = compra) <> 501.00 then raise exception 'FALHA: editar compra'; end if;
  if (select parcelas from public.card_purchases where id = compra) <> 4 then raise exception 'FALHA: parcelas da compra'; end if;
  -- resto do arredondamento na 1ª parcela: 10,00 em 3 = 3,34 + 3,33 + 3,33
  perform public.editar_compra(compra, 'Revisão da moto', 10.00, 3, current_date, veic);
  if (select valor from public.installments where compra_id = compra and numero = 1) <> 3.34 then raise exception 'FALHA: arredondamento'; end if;
end $$;

-- B entra no casal: vê e edita exercícios do casal, mas não as cargas nem os lançamentos de A
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));

do $$
declare n int;
begin
  update public.exercicios set grupo = 'Costas' where nome = 'Remada unilateral';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALHA: B não editou exercício do casal'; end if;
  select count(*) into n from public.exercise_loads;
  if n <> 2 then raise exception 'FALHA: B deveria VER as cargas de A (n=%)', n; end if;
  update public.exercise_loads set carga_kg = 999;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou carga de A'; end if;
  -- desde a 0009 as finanças são do casal: B corrige a compra que A lançou
  perform public.editar_compra((select id from public.card_purchases limit 1), 'Corrigido por B', 1.00, 1, current_date, null);
  if not exists (select 1 from public.card_purchases where descricao = 'Corrigido por B') then raise exception 'FALHA: B não editou compra do casal'; end if;
end $$;

-- anônimo não vê nada
reset role;
set local role anon;
do $$ begin
  begin perform 1 from public.exercicios; raise exception 'FALHA: anon leu exercicios';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.exercise_loads; raise exception 'FALHA: anon leu cargas';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
