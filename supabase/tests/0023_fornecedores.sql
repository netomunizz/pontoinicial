insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000006a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-d1@exemplo.invalid', '{"nome":"D1"}'),
 ('00000000-0000-4000-a000-00000000006b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-d2@exemplo.invalid', '{"nome":"D2"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000006a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal D');
insert into public.categories (nome, tipo, valor_fixo) values ('Teste fixo', 'despesa', 119.90);
select set_config('teste.cat', (select id::text from public.categories where nome = 'Teste fixo'), true);
insert into public.fornecedores (categoria_id, nome, valor_fixo) values (current_setting('teste.cat')::uuid, 'Forn A', 99.90);
do $$ declare n int; c uuid := current_setting('teste.cat')::uuid; begin
  update public.categories set valor_fixo = 129.90 where id = c;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FALHA: o valor fixo da categoria não mudou'; end if;
  update public.fornecedores set nome = 'Forn B', valor_fixo = 89.90 where categoria_id = c;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FALHA: o fornecedor não mudou'; end if;
  begin update public.categories set valor_fixo = 0 where id = c; raise exception 'FALHA: categoria aceitou valor zero';
  exception when check_violation then null; end;
  begin update public.fornecedores set valor_fixo = -5 where categoria_id = c; raise exception 'FALHA: fornecedor aceitou valor negativo';
  exception when check_violation then null; end;
  begin insert into public.fornecedores (categoria_id, nome) values (c, ' forn b '); raise exception 'FALHA: aceitou fornecedor repetido';
  exception when unique_violation then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000006b","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal E');
do $$ declare n int; c uuid := current_setting('teste.cat')::uuid; begin
  if exists (select 1 from public.fornecedores where categoria_id = c) then raise exception 'FALHA: outro casal viu o fornecedor'; end if;
  update public.categories set valor_fixo = 1 where id = c;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FALHA: outro casal mudou o valor da categoria'; end if;
  update public.fornecedores set nome = 'X' where categoria_id = c;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FALHA: outro casal mudou o fornecedor'; end if;
  delete from public.fornecedores where categoria_id = c;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FALHA: outro casal apagou o fornecedor'; end if;
  begin insert into public.fornecedores (categoria_id, nome) values (c, 'Invasor'); raise exception 'FALHA: outro casal pôs fornecedor na categoria alheia';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform 1 from public.fornecedores; raise exception 'FALHA: visitante leu fornecedores';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000006a","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; c uuid := current_setting('teste.cat')::uuid; begin
  update public.categories set valor_fixo = null where id = c;
  if (select valor_fixo from public.categories where id = c) is not null then raise exception 'FALHA: não soltou o valor fixo'; end if;
  delete from public.fornecedores where categoria_id = c;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FALHA: não apagou o próprio fornecedor'; end if;
end $$;
reset role;

-- cobrança todo mês
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000006a","role":"authenticated"}', true);
set local role authenticated;
do $$ declare c uuid := current_setting('teste.cat')::uuid; f uuid; n int; mes2 date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '2 months')::date; b uuid; begin
  if (select count(*) from public.categories where nome in ('Água','Luz','Internet')) <> 3 then raise exception 'FALHA: categorias iniciais não foram separadas'; end if;
  if (select count(*) from public.fornecedores where nome in ('Embasa','Coelba','FBNet')) <> 3 then raise exception 'FALHA: fornecedores iniciais não foram criados'; end if;
  -- uma conta lançada à mão no 3º mês não pode duplicar
  perform public.criar_contas_mensais('Teste fixo', 50, mes2 + 4, 1, c, false);
  insert into public.fornecedores (categoria_id, nome, valor_fixo, dia_vencimento) values (c, 'Mensal', 119.90, 31) returning id into f;
  select count(*) into n from public.bills where cobranca_de = f;
  if n <> 12 then raise exception 'FALHA: esperava 12 contas geradas, vieram %', n; end if;
  if exists (select 1 from public.bills where cobranca_de = f and cobranca_mes = mes2) then raise exception 'FALHA: duplicou a conta lançada à mão'; end if;
  if exists (select 1 from public.bills where cobranca_de = f and (valor <> 119.90 or variavel or descricao <> 'Teste fixo – Mensal'
     or vencimento <> (cobranca_mes + interval '1 month' - interval '1 day')::date)) then raise exception 'FALHA: conta gerada errada'; end if;
  -- cancelar um mês não volta ao renovar
  select id into b from public.bills where cobranca_de = f order by vencimento desc limit 1;
  perform public.cancelar_conta(b);
  perform public.renovar_cobrancas(); perform public.renovar_cobrancas();
  select count(*) into n from public.bills where cobranca_de = f and status = 'pendente';
  if n <> 11 then raise exception 'FALHA: renovar duplicou ou recriou (% pendentes)', n; end if;
  -- mudar valor e dia acerta as pendentes
  update public.fornecedores set valor_fixo = null, dia_vencimento = 5 where id = f;
  if exists (select 1 from public.bills where cobranca_de = f and status = 'pendente' and cobranca_mes > current_date and (not variavel or extract(day from vencimento) <> 5)) then raise exception 'FALHA: pendentes não acompanharam'; end if;
  -- esconder a categoria desliga
  update public.categories set ativa = false where id = c;
  if exists (select 1 from public.bills where cobranca_de = f and status = 'pendente') then raise exception 'FALHA: categoria escondida continuou cobrando'; end if;
  update public.categories set ativa = true where id = c;
  if not exists (select 1 from public.bills where cobranca_de = f and status = 'pendente') then raise exception 'FALHA: reativar não voltou a cobrar'; end if;
  delete from public.fornecedores where id = f;
  if exists (select 1 from public.bills where cobranca_de = f and status = 'pendente') then raise exception 'FALHA: apagar o fornecedor não parou a cobrança'; end if;
  if not exists (select 1 from public.bills where cobranca_de = f and status = 'cancelada') then raise exception 'FALHA: histórico sumiu'; end if;
  -- direto na categoria, a partir de um mês futuro
  update public.categories set dia_vencimento = 10, valor_fixo = 80, cobrar_desde = mes2 + 40 where id = c;
  if exists (select 1 from public.bills where cobranca_de = c and vencimento < mes2 + 40) then raise exception 'FALHA: cobrou antes do início'; end if;
  if not exists (select 1 from public.bills where cobranca_de = c) then raise exception 'FALHA: categoria não gerou cobrança'; end if;
end $$;
do $$ begin
  update public.categories set dia_vencimento = 10 where tipo = 'receita';
  raise exception 'FALHA: entrada aceitou cobrança';
exception when check_violation then null; end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000006b","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.renovar_cobrancas();
  if exists (select 1 from public.bills where cobranca_de is not null) then raise exception 'FALHA: cobrança vazou para outro casal'; end if;
end $$;
reset role;

-- modo teste: some com fornecedores e cobranças do teste, e não toca nos reais
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000006a","role":"authenticated"}', true);
set local role authenticated;
select set_config('teste.antes', (select count(*) from public.fornecedores)::text || '/' || (select count(*) from public.bills)::text, true);
select public.entrar_modo_teste();
insert into public.fornecedores (categoria_id, nome, valor_fixo, dia_vencimento) select id, 'So teste', 10, 28 from public.categories where nome = 'Internet';
do $$ begin if not exists (select 1 from public.bills where descricao = 'Internet – So teste') then raise exception 'FALHA: cobrança não nasceu no modo teste'; end if; end $$;
select public.sair_modo_teste();
do $$ begin
  if current_setting('teste.antes') <> (select count(*) from public.fornecedores)::text || '/' || (select count(*) from public.bills)::text then raise exception 'FALHA: modo teste mexeu nos dados reais'; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.fornecedores where nome = 'So teste') or exists (select 1 from public.bills where descricao = 'Internet – So teste') then raise exception 'FALHA: sobrou dado do modo teste'; end if;
end $$;
