-- Testes da 0022: ficha ativa e cronômetro aberto no real não travam o modo teste; o par edita o atalho do casal.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000005a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c1@exemplo.invalid', '{"nome":"C1"}'),
 ('00000000-0000-4000-a000-00000000005b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-c2@exemplo.invalid', '{"nome":"C2"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000005a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal C');
insert into public.fichas (nome, ativa) values ('Ficha real', true);
insert into public.study_subjects (nome) values ('Mat real');
insert into public.study_sessions (materia_id, dia, minutos, inicio) select id, current_date, null, now() from public.study_subjects where nome = 'Mat real';
insert into public.favoritos (nome, tipo, user_id) values ('Atalho C1', 'saida', auth.uid());
select set_config('teste.codigo', (select codigo_convite from public.households), true);
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000005b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
do $$ declare n int; begin
  update public.favoritos set nome = 'Atalho editado' where nome = 'Atalho C1';
  get diagnostics n = row_count; if n <> 1 then raise exception 'FALHA: o par não conseguiu editar o atalho do casal'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000005a","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_modo_teste();
insert into public.fichas (nome, ativa) values ('Ficha teste', true);
insert into public.study_subjects (nome) values ('Mat teste');
insert into public.study_sessions (materia_id, dia, minutos, inicio) select id, current_date, null, now() from public.study_subjects where nome = 'Mat teste';
select public.sair_modo_teste();
do $$ begin
  if (select count(*) from public.fichas where ativa) <> 1 then raise exception 'FALHA: ficha real sumiu ou sobrou ficha de teste'; end if;
  if (select count(*) from public.study_sessions where minutos is null) <> 1 then raise exception 'FALHA: cronômetro real sumiu'; end if;
end $$;
reset role;
