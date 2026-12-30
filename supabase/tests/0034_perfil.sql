insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-p1@exemplo.invalid', '{"nome":"P1"}'),
 ('00000000-0000-4000-a000-0000000000e2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-p2@exemplo.invalid', '{"nome":"P2"}'),
 ('00000000-0000-4000-a000-0000000000e3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-p3@exemplo.invalid', '{"nome":"P3"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.casa', public.criar_household('Casal P')::text, true);
reset role;
insert into public.household_members (household_id, user_id, papel) values (current_setting('t.casa')::uuid, '00000000-0000-4000-a000-0000000000e2', 'membro');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e3","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.outra', public.criar_household('Outro casal')::text, true);
reset role;

-- datas do casal: o par grava, ninguém de fora vê
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e2","role":"authenticated"}', true);
set local role authenticated;
select public.salvar_datas_casal('2020-03-10', '2023-08-05');
do $$ begin
  if (select juntos_desde from public.households where id = current_setting('t.casa')::uuid) <> '2020-03-10' then raise exception 'FALHA: par não gravou juntos'; end if;
  begin perform public.salvar_datas_casal('2020-03-10', '2099-01-01'); raise exception 'FALHA: aceitou data no futuro'; exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin perform public.salvar_datas_casal('2024-01-01', '2023-01-01'); raise exception 'FALHA: casados antes de juntos'; exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; end;
  begin update public.households set juntos_desde = '2000-01-01'; raise exception 'FALHA: update direto em households'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e3","role":"authenticated"}', true);
set local role authenticated;
select public.salvar_datas_casal(null, null);
reset role;
do $$ begin
  if (select casados_desde from public.households where id = current_setting('t.casa')::uuid) <> '2023-08-05' then raise exception 'FALHA: outro casal mexeu nas datas'; end if;
end $$;

-- meta de água: trocar guarda a antiga para os dias passados
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
update public.profiles set meta_agua_ml = 2000 where id = '00000000-0000-4000-a000-0000000000e1';
update public.profiles set meta_agua_ml = 3000 where id = '00000000-0000-4000-a000-0000000000e1';
do $$ begin
  if (select count(*) from public.metas_agua where user_id = '00000000-0000-4000-a000-0000000000e1') <> 2 then raise exception 'FALHA: histórico da água devia ter 2 linhas'; end if;
  if (select ml from public.metas_agua where user_id = '00000000-0000-4000-a000-0000000000e1' and desde = '1900-01-01') <> 2000 then raise exception 'FALHA: meta antiga não guardada'; end if;
  if (select ml from public.metas_agua where user_id = '00000000-0000-4000-a000-0000000000e1' and desde > '1900-01-01') <> 3000 then raise exception 'FALHA: meta nova de hoje'; end if;
  begin insert into public.metas_agua (household_id, user_id, desde, ml) values (current_setting('t.casa')::uuid, auth.uid(), '2020-01-01', 1000); raise exception 'FALHA: insert direto no histórico'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e2","role":"authenticated"}', true);
set local role authenticated;
do $$ begin if (select count(*) from public.metas_agua) <> 2 then raise exception 'FALHA: par não vê o histórico do casal'; end if; end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000e3","role":"authenticated"}', true);
set local role authenticated;
do $$ begin if (select count(*) from public.metas_agua) <> 0 then raise exception 'FALHA: outro casal vê o histórico'; end if; end $$;
reset role;
