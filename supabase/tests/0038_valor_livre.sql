insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-d1@exemplo.invalid', '{"nome":"D1"}'),
 ('00000000-0000-4000-a000-0000000000d3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-d3@exemplo.invalid', '{"nome":"D3"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal D');
insert into public.produtos (nome, valor_livre) values ('Outros', true);
update public.produtos set valor_livre = false where nome = 'Outros';
update public.produtos set valor_livre = true where nome = 'Outros';
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000d3","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Outro D');
update public.produtos set valor_livre = false;
reset role;
do $$ begin
  if not (select valor_livre from public.produtos where nome = 'Outros' and dono_id = '00000000-0000-4000-a000-0000000000d1') then raise exception 'FALHA: outro casal mudou o produto'; end if;
end $$;
select 'valor livre: ok';
