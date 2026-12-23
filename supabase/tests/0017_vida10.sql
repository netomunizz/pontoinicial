-- Testes da 0017: metas são individuais (o par NÃO vê nem mexe); metas da semana no perfil.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"B"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
select set_config('teste.codigo', (select h.codigo_convite from public.households h join public.household_members m on m.household_id = h.id where m.user_id = '00000000-0000-4000-a000-00000000000a'), true);
insert into public.metas (titulo, area, alvo, unidade) values ('Ler livros', 'Estudos e educação', 12, 'livros');
update public.profiles set meta_treinos_semana = 5, meta_estudo_semana_min = 240 where id = auth.uid();
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
do $$
declare ok boolean;
begin
  if exists (select 1 from public.metas) then raise exception 'FALHA: o par vê a meta do outro'; end if;
  update public.metas set atual = 5;
  delete from public.metas;
  ok := false;
  begin insert into public.metas (user_id, titulo, area, alvo) values ('00000000-0000-4000-a000-00000000000a', 'x', 'y', 1); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: criou meta em nome do outro'; end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
do $$
declare ok boolean;
begin
  if (select atual from public.metas where titulo = 'Ler livros') <> 0 then raise exception 'FALHA: o par mexeu na meta'; end if;
  update public.metas set atual = 3 where titulo = 'Ler livros';
  if (select atual from public.metas where titulo = 'Ler livros') <> 3 then raise exception 'FALHA: dono não atualiza a própria meta'; end if;
  if (select meta_treinos_semana from public.profiles where id = auth.uid()) <> 5 then raise exception 'FALHA: meta de treinos'; end if;
  ok := false; begin insert into public.metas (titulo, area, alvo) values ('zero', 'x', 0); exception when others then ok := true; end;
  if not ok then raise exception 'FALHA: aceitou alvo zero'; end if;
end $$;
reset role;
