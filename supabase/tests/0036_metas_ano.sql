insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000f7', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-m1@exemplo.invalid', '{"nome":"M1"}'),
 ('00000000-0000-4000-a000-0000000000f8', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-m2@exemplo.invalid', '{"nome":"M2"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f7","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.casa', public.criar_household('Casal M')::text, true);
reset role;
insert into public.household_members (household_id, user_id, papel) values (current_setting('t.casa')::uuid, '00000000-0000-4000-a000-0000000000f8', 'membro');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f7","role":"authenticated"}', true);
set local role authenticated;
insert into public.metas (titulo, area, alvo, atual, tipo, meses, ano) values ('Treinar todo mês', 'Treino', 12, 3, 'mensal', 7, 2027);
insert into public.metas (titulo, area, alvo, atual, ano, prazo) values ('Ler livros', 'Leitura', 4, 1, 2027, '2027-12-31');
do $$ begin
  if (select count(*) from public.metas where ano = 2027) <> 2 then raise exception 'FALHA: metas do ano'; end if;
  begin insert into public.metas (titulo, area, alvo, tipo, meses) values ('x', 'Treino', 12, 'mensal', 4096); raise exception 'FALHA: mês 13 aceito';
  exception when check_violation then null; end;
  begin insert into public.metas (titulo, area, alvo, tipo) values ('x', 'Treino', 13, 'mensal'); raise exception 'FALHA: mensal com 13 meses';
  exception when check_violation then null; end;
  begin insert into public.metas (titulo, area, alvo, tipo) values ('x', 'Treino', 1, 'semanal'); raise exception 'FALHA: tipo inventado';
  exception when check_violation then null; end;
end $$;
update public.metas set encerrada_em = now() where ano = 2027;
do $$ begin
  if (select count(*) from public.metas where encerrada_em is not null) <> 2 then raise exception 'FALHA: encerrar o ano'; end if;
end $$;
reset role;

-- o par continua sem ver nem encerrar
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000f8","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.metas) then raise exception 'FALHA: o par viu metas'; end if;
end $$;
update public.metas set encerrada_em = null;
reset role;
do $$ begin
  if exists (select 1 from public.metas where encerrada_em is null and titulo in ('Treinar todo mês', 'Ler livros')) then raise exception 'FALHA: o par reabriu'; end if;
end $$;
select 'metas por ano: ok';
