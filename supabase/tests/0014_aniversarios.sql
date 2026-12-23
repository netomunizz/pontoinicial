-- Testes da 0014: nascimento vira aniversário do casal na agenda.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"Ana"}'),
 ('00000000-0000-4000-a000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-b@exemplo.invalid', '{"nome":"Beto"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
do $$
declare a public.agenda;
begin
  update public.profiles set nascimento = '1995-03-14' where id = auth.uid();
  select * into a from public.agenda where aniversario_de = auth.uid();
  if a.id is null or a.titulo <> 'Aniversário de Ana' or not a.repete_anual or not a.compartilhado or a.dia <> '1995-03-14' then raise exception 'FALHA: aniversário não criado certo'; end if;
  update public.profiles set nascimento = '1995-03-15', nome = 'Ana Paula' where id = auth.uid();
  if (select count(*) from public.agenda where aniversario_de = auth.uid()) <> 1 then raise exception 'FALHA: duplicou aniversário'; end if;
  if (select titulo || dia from public.agenda where aniversario_de = auth.uid()) <> 'Aniversário de Ana Paula1995-03-15' then raise exception 'FALHA: não atualizou'; end if;
  begin
    insert into public.agenda (tipo, titulo, dia, aniversario_de) values ('data', 'falso', current_date, '00000000-0000-4000-a000-00000000000b');
    raise exception 'FALHA: criou aniversário de outra pessoa pela API';
  exception when insufficient_privilege then null; end;
  begin
    update public.agenda set aniversario_de = null where aniversario_de = auth.uid();
    raise exception 'FALHA: mexeu no vínculo do aniversário';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set nascimento = '1800-01-01' where id = auth.uid();
    raise exception 'FALHA: aceitou nascimento absurdo';
  exception when check_violation then null; end;
  -- lembrete normal continua funcionando
  insert into public.agenda (tipo, titulo, dia, compartilhado) values ('lembrete', 'Revisão', current_date, true);
  update public.profiles set nascimento = null where id = auth.uid();
  if exists (select 1 from public.agenda where aniversario_de = auth.uid()) then raise exception 'FALHA: não apagou ao limpar nascimento'; end if;
  update public.profiles set nascimento = '1995-03-14' where id = auth.uid();
end $$;
-- B entra no espaço com nascimento já salvo: aniversário aparece
reset role;
update public.profiles set nascimento = '1993-07-01' where id = '00000000-0000-4000-a000-00000000000b';
select set_config('teste.codigo', (select h.codigo_convite from public.households h join public.household_members m on m.household_id = h.id where m.user_id = '00000000-0000-4000-a000-00000000000a'), true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select public.entrar_household(current_setting('teste.codigo'));
do $$
begin
  if (select count(*) from public.agenda where aniversario_de is not null) <> 2 then raise exception 'FALHA: B não vê os 2 aniversários'; end if;
end $$;
reset role;
