-- Testes da 0016: tipos de cardio do casal; conta de pessoa só recebe; Dinheiro em espécie criado; saldo do casal sem pessoas.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
do $$
declare dinheiro uuid; outras uuid; mae uuid; t uuid; ok boolean;
begin
  select id into dinheiro from public.accounts where tipo = 'dinheiro' and nome = 'Dinheiro em espécie';
  select id into outras from public.accounts where tipo = 'pessoa' and nome = 'Outras pessoas';
  if dinheiro is null then raise exception 'FALHA: casal novo sem Dinheiro em espécie'; end if;
  if outras is null then raise exception 'FALHA: casal novo sem Outras pessoas'; end if;
  if not exists (select 1 from public.cardio_tipos where nome = 'Corrida') then raise exception 'FALHA: casal novo sem tipos de cardio'; end if;
  insert into public.cardio_tipos (nome) values ('Remo');
  ok := false; begin insert into public.cardio_tipos (nome) values ('Remo'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: cardio repetido'; end if;

  insert into public.accounts (nome, tipo) values ('Mãe', 'pessoa') returning id into mae;
  perform public.lancar(dinheiro, 'entrada', 200, current_date, 'Saque', null);
  t := public.transferir(dinheiro, mae, 50, current_date, 'Pix');

  if (select saldo from public.saldos where conta_id = dinheiro) <> 150 then raise exception 'FALHA: saldo do dinheiro'; end if;
  if exists (select 1 from public.saldos where conta_id = mae) then raise exception 'FALHA: pessoa aparece no saldo do casal'; end if;
  if (select recebido from public.pessoas where conta_id = mae) <> 50 then raise exception 'FALHA: pessoa não mostra o recebido'; end if;

  ok := false; begin perform public.transferir(mae, dinheiro, 10, current_date, 'volta'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: pessoa conseguiu enviar Pix'; end if;
  ok := false; begin perform public.lancar(mae, 'saida', 10, current_date, 'gasto', null); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: pessoa conseguiu ter gasto'; end if;
  ok := false; begin perform public.lancar(mae, 'entrada', 10, current_date, 'entrada', null); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: pessoa conseguiu ter entrada'; end if;
  ok := false; begin perform public.lancar(mae, 'ajuste', -10, current_date, 'acerto', null); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: pessoa conseguiu ajuste'; end if;
  ok := false; begin update public.accounts set tipo = 'corrente' where id = mae; exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: conta de pessoa com Pix virou conta nossa'; end if;

  perform public.estornar((select id from public.transactions where transferencia_id = t and valor < 0));
  if (select recebido from public.pessoas where conta_id = mae) <> 0 then raise exception 'FALHA: apagar o Pix não desfez'; end if;
  if (select saldo from public.saldos where conta_id = dinheiro) <> 200 then raise exception 'FALHA: apagar o Pix não devolveu o saldo'; end if;
end $$;
reset role;
-- outro casal não vê os cardios deste
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c@exemplo.invalid', '{"nome":"C"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.cardio_tipos where nome = 'Remo') then raise exception 'FALHA: C vê cardio de outro casal'; end if;
  if exists (select 1 from public.pessoas) then raise exception 'FALHA: C vê pessoas de outro casal'; end if;
end $$;
reset role;
