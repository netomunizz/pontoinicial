-- Testes da 0020: modo teste isola, apaga tudo ao sair e não toca nos dados reais; só admin.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000003a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-t1@exemplo.invalid', '{"nome":"Admin"}'),
 ('00000000-0000-4000-a000-00000000003b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-t2@exemplo.invalid', '{"nome":"Par"}'),
 ('00000000-0000-4000-a000-00000000003c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zz.simula@pontoinicial.app', '{"nome":"Simulada"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000003a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal real');
select set_config('teste.codigo', (select h.codigo_convite from public.households h join public.household_members m on m.household_id = h.id where m.user_id = '00000000-0000-4000-a000-00000000003a'), true);
select public.lancar((select id from public.accounts where nome = 'Dinheiro em espécie'), 'entrada', 100, '2027-03-01', 'Real', null);
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000003b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
do $$ declare ok boolean; begin
  ok := false; begin perform public.entrar_modo_teste(); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: membro (não admin) entrou no modo teste'; end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000003a","role":"authenticated"}', true);
set local role authenticated;
select set_config('teste.real', privado.meu_household()::text, true);
do $$ begin if public.modo_teste_ativo() then raise exception 'FALHA: começou ligado'; end if; end $$;
select public.entrar_modo_teste();
select set_config('teste.codigo2', (select codigo_convite from public.households), true);
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000003c","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo2'));
select public.lancar((select id from public.accounts where nome = 'Dinheiro em espécie'), 'saida', 5, '2027-03-02', 'Simulada', null);
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000003a","role":"authenticated"}', true);
set local role authenticated;
do $$
declare real uuid := current_setting('teste.real')::uuid; t uuid := privado.meu_household(); ok boolean;
begin
  if not public.modo_teste_ativo() or privado.meu_household() <> t or t = real then raise exception 'FALHA: não entrou no espaço de teste'; end if;
  if exists (select 1 from public.transactions where descricao = 'Real') then raise exception 'FALHA: o teste enxerga dados reais'; end if;
  if not exists (select 1 from public.categories) or not exists (select 1 from public.accounts where nome = 'Dinheiro em espécie') then raise exception 'FALHA: espaço de teste sem o básico'; end if;
  perform public.lancar((select id from public.accounts where nome = 'Dinheiro em espécie'), 'entrada', 999, '2027-03-02', 'Teste', null);
  insert into public.daily_checkins (dia, treino) values ('2027-03-02', true);
  ok := false; begin perform public.entrar_modo_teste(); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: entrou duas vezes'; end if;
  perform public.sair_modo_teste();
  if public.modo_teste_ativo() or privado.meu_household() <> real then raise exception 'FALHA: não voltou ao espaço real'; end if;
  if (select papel from public.household_members where user_id = auth.uid()) <> 'admin' then raise exception 'FALHA: perdeu o papel de admin'; end if;
  if exists (select 1 from public.households where id = t) then raise exception 'FALHA: espaço de teste ficou'; end if;
  if (select count(*) from public.transactions where descricao = 'Teste') > 0 then raise exception 'FALHA: lançamento de teste ficou'; end if;
  if not exists (select 1 from public.transactions where descricao = 'Real') then raise exception 'FALHA: perdeu dado real'; end if;
  if exists (select 1 from public.daily_checkins where dia = '2027-03-02') then raise exception 'FALHA: check-in de teste ficou'; end if;
  if (select count(*) from public.household_members where household_id = real) <> 2 then raise exception 'FALHA: casal real desfeito'; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from auth.users where email = 'zz.simula@pontoinicial.app') then raise exception 'FALHA: pessoa de teste zz ficou'; end if;
  if not exists (select 1 from auth.users where email = 'teste-t2@exemplo.invalid') then raise exception 'FALHA: apagou pessoa real'; end if;
end $$;
