insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000ba', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-j1@exemplo.invalid', '{"nome":"J1"}'),
 ('00000000-0000-4000-a000-0000000000bb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-j2@exemplo.invalid', '{"nome":"J2"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000ba","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal M');
reset role;
insert into public.household_members (household_id, user_id) select household_id, '00000000-0000-4000-a000-0000000000bb' from public.household_members where user_id = '00000000-0000-4000-a000-0000000000ba';
set local role authenticated;
do $$ declare ruim int := 0; begin
  insert into public.empreender_datas (nome, tipo, dia, telefone, comprou, comprador_nome, comprador_relacao, comprador_telefone) values ('Bebe X', 'bebe', '2026-10-31', null, 'parente', 'Tia Y', 'tia', '11900000000');
  insert into public.empreender_tarefas (titulo) values ('Comprar caixa');
  insert into public.metas (titulo, area, alvo) values ('Meta secreta', 'Pessoal', 1);
  update public.empreender_datas set falado_ate = '2027-01-31', nome = 'Bebe Z';
  if (select nome from public.empreender_datas) <> 'Bebe Z' then raise exception 'FALHA: editar'; end if;
  begin insert into public.empreender_datas (nome, tipo, dia, telefone) values ('x', 'aniversario', '2020-01-01', 'abc'); ruim := ruim + 1; exception when check_violation then null; end;
  begin insert into public.empreender_datas (nome, tipo, dia) values ('x', 'outra', '2020-01-01'); ruim := ruim + 1; exception when check_violation then null; end;
  begin insert into public.empreender_tarefas (titulo, user_id) values ('x', '00000000-0000-4000-a000-0000000000bb'); ruim := ruim + 1; exception when insufficient_privilege then null; end;
  if ruim > 0 then raise exception 'FALHA: aceitou dado inválido (%)', ruim; end if;
  if not exists (select 1 from public.audit_logs where tabela = 'metas') then raise exception 'FALHA: dono não vê o próprio histórico'; end if;
end $$;
-- o par, do mesmo casal, não vê nem mexe
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000bb","role":"authenticated"}', true);
do $$ declare n int; begin
  if exists (select 1 from public.empreender_datas) or exists (select 1 from public.empreender_tarefas) then raise exception 'FALHA: o par viu'; end if;
  if exists (select 1 from public.audit_logs where tabela in ('metas', 'empreender_datas', 'empreender_tarefas')) then raise exception 'FALHA: o par viu pelo histórico'; end if;
  update public.empreender_datas set nome = 'invasor'; get diagnostics n = row_count; if n > 0 then raise exception 'FALHA: o par editou'; end if;
  delete from public.empreender_tarefas; get diagnostics n = row_count; if n > 0 then raise exception 'FALHA: o par apagou'; end if;
end $$;
reset role;
do $$ begin
  if (select nome from public.empreender_datas where telefone is null and comprador_telefone = '11900000000') <> 'Bebe Z' then raise exception 'FALHA: dado mudou'; end if;
  if has_table_privilege('anon', 'public.empreender_datas', 'select') or has_table_privilege('anon', 'public.empreender_tarefas', 'select') then raise exception 'FALHA: anon'; end if;
end $$;
