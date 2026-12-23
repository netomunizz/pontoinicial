insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000007a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e1@exemplo.invalid', '{"nome":"E1"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000007a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal F');
do $$ declare c uuid; f uuid; m0 date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date; ate date := (m0 + interval '4 months')::date - 1; n int; begin
  insert into public.categories (nome, tipo) values ('Teste seguro', 'despesa') returning id into c;
  insert into public.fornecedores (categoria_id, nome, valor_fixo, dia_vencimento, valor_ate) values (c, 'Seg', 180, 28, ate) returning id into f;
  if exists (select 1 from public.bills where cobranca_de = f and cobranca_mes <= ate and (variavel or valor <> 180)) then raise exception 'FALHA: valor errado dentro do prazo'; end if;
  if exists (select 1 from public.bills where cobranca_de = f and cobranca_mes > ate and not variavel) then raise exception 'FALHA: usou o valor velho depois do prazo'; end if;
  select count(*) into n from public.bills where cobranca_de = f and variavel; if n < 8 then raise exception 'FALHA: parou de cobrar depois do prazo (%)', n; end if;
  perform public.renovar_cobrancas();
  -- novo valor, com novo prazo
  update public.fornecedores set valor_fixo = 210, valor_ate = (m0 + interval '7 months')::date - 1 where id = f;
  if exists (select 1 from public.bills where cobranca_de = f and cobranca_mes < m0 + interval '7 months' and (variavel or valor <> 210)) then raise exception 'FALHA: novo valor não entrou'; end if;
  if exists (select 1 from public.bills where cobranca_de = f and cobranca_mes >= m0 + interval '7 months' and not variavel) then raise exception 'FALHA: novo prazo ignorado'; end if;
  -- sem prazo: vale sempre
  update public.fornecedores set valor_ate = null where id = f;
  if exists (select 1 from public.bills where cobranca_de = f and (variavel or valor <> 210)) then raise exception 'FALHA: sem prazo deveria valer sempre'; end if;
  -- prazo na categoria vale para o fornecedor sem valor próprio
  update public.fornecedores set valor_fixo = null where id = f;
  update public.categories set valor_fixo = 90, valor_ate = ate where id = c;
  if not exists (select 1 from public.bills where cobranca_de = f and valor = 90 and not variavel) or exists (select 1 from public.bills where cobranca_de = f and cobranca_mes > ate and not variavel) then raise exception 'FALHA: prazo da categoria'; end if;
end $$;
reset role;
-- conta que venceu sem valor recebe o novo valor quando ele é informado
update public.bills set vencimento = current_date - 5, variavel = true, valor = 1 where id = (select id from public.bills where descricao = 'Teste seguro – Seg' order by vencimento limit 1);
set local role authenticated;
update public.fornecedores set valor_fixo = 77, valor_ate = null where nome = 'Seg';
do $$ begin
  if exists (select 1 from public.bills where descricao = 'Teste seguro – Seg' and status = 'pendente' and (variavel or valor <> 77)) then raise exception 'FALHA: atrasada sem valor não recebeu o novo'; end if;
end $$;
reset role;
