insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000ca', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-k1@exemplo.invalid', '{"nome":"K1"}'),
 ('00000000-0000-4000-a000-0000000000cb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-k2@exemplo.invalid', '{"nome":"K2"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000ca","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal N');
do $$ declare s text; a uuid; falhou boolean; begin
  perform public.criar_contas_mensais('Celular P', 100, date '2027-01-31', 3, null, false);
  perform public.criar_contas_mensais('Sofa P', 80, date '2027-01-10', 2, null, false, 5);
  perform public.criar_contas_mensais('Agua P', 1, date '2027-01-10', 3, null, true);
  perform public.criar_contas_mensais('Unica P', 9, date '2027-01-10', 1);
  select string_agg(descricao || coalesce(parcela || '/' || parcelas, '-'), ' ' order by descricao, vencimento) into s from public.bills;
  if s <> 'Agua P- Agua P- Agua P- Celular P1/3 Celular P2/3 Celular P3/3 Sofa P5/6 Sofa P6/6 Unica P-' then raise exception 'FALHA: numeração %', s; end if;
  -- já estava na 4 de 6: esta e as próximas acompanham, junto com o novo dia
  select id into a from public.bills where descricao = 'Celular P' and parcela = 1;
  perform public.editar_conta_parcela(a, 'Celular P', 110, date '2027-01-15', null, false, true, 4, 6);
  select string_agg(parcela || '/' || parcelas || ' ' || vencimento || ' ' || valor, ',' order by vencimento) into s from public.bills where descricao = 'Celular P';
  if s <> '4/6 2027-01-15 110.00,5/6 2027-02-15 110.00,6/6 2027-03-15 110.00' then raise exception 'FALHA: renumerar %', s; end if;
  falhou := false; begin perform public.editar_conta_parcela(a, 'x', 1, date '2027-01-15', null, false, true, 5, 6); exception when others then falhou := true; end;
  if not falhou or exists (select 1 from public.bills where descricao = 'x') then raise exception 'FALHA: aceitou mais parcelas do que cabem'; end if;
  falhou := false; begin perform public.editar_conta_parcela(a, 'x', 1, date '2027-01-15', null, false, false, 3, null); exception when others then falhou := true; end;
  if not falhou then raise exception 'FALHA: parcela sem total'; end if;
  perform public.editar_conta_parcela(a, 'Celular P', 110, date '2027-01-15', null, false, true, null, null);
  if exists (select 1 from public.bills where descricao = 'Celular P' and parcela is not null) then raise exception 'FALHA: tirar o número'; end if;
  perform set_config('t.a', a::text, true);
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000cb","role":"authenticated"}', true);
select public.criar_household('Casal O');
do $$ begin
  begin perform public.editar_conta_parcela(current_setting('t.a')::uuid, 'invasor', 1, current_date, null, false, false, 1, 2); exception when others then return; end;
  raise exception 'FALHA: outro casal editou';
end $$;
reset role;
do $$ begin if has_function_privilege('anon', 'public.editar_conta_parcela(uuid,text,numeric,date,uuid,boolean,boolean,int,int)', 'execute') or has_function_privilege('anon', 'public.criar_contas_mensais(text,numeric,date,int,uuid,boolean,int)', 'execute') then raise exception 'FALHA: anon'; end if; end $$;
