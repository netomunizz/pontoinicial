insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-d1@exemplo.invalid', '{"nome":"D1"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Casal D');
insert into public.negocios (nome) values ('Oficina');
do $$ begin
  if (select tipo from public.negocios where nome = 'Oficina') <> 'produtos' then raise exception 'FALHA: tipo padrão'; end if;
  update public.negocios set tipo = 'servicos' where nome = 'Oficina';
  if (select tipo from public.negocios where nome = 'Oficina') <> 'servicos' then raise exception 'FALHA: não trocou o tipo'; end if;
  begin update public.negocios set tipo = 'qualquer'; raise exception 'FALHA: aceitou tipo inválido';
  exception when others then if sqlerrm like 'FALHA%' then raise; end if; end;
end $$;
reset role;
select 'tipo do negócio: ok';
