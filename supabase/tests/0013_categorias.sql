-- Testes da 0013: árvore final das categorias de um casal novo.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
 ('00000000-0000-4000-a000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-a@exemplo.invalid', '{"nome":"A"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select public.criar_household('Teste');
do $$
declare n int;
begin
  if exists (select 1 from public.categories where not ativa) then raise exception 'FALHA: casal novo com categoria escondida'; end if;
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.nome = 'Lanche') is distinct from 'Lazer' then raise exception 'FALHA: Lanche fora de Lazer'; end if;
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.nome = 'Farmácia') is distinct from 'Corpo e saúde' then raise exception 'FALHA: Farmácia'; end if;
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.nome = 'Roupas') is distinct from 'Compras' then raise exception 'FALHA: Roupas'; end if;
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.tipo = 'receita' and c.nome = 'Rendimentos') is distinct from 'Dinheiro' then raise exception 'FALHA: Rendimentos'; end if;
  if exists (select 1 from public.categories where nome in ('Mercado', 'Restaurante', 'Alimentação', 'Condomínio', 'Renda extra', 'Investimentos')) then raise exception 'FALHA: sobrou categoria antiga'; end if;
  select count(*) into n from public.categories where pai_id is null and tipo = 'despesa';
  if n <> 10 then raise exception 'FALHA: esperava 10 grupos de gasto, veio %', n; end if;
  if (select count(*) from public.categories c join public.categories g on g.id = c.pai_id where g.nome = 'Confeitaria') <> 5 then raise exception 'FALHA: Confeitaria sem as 5 subcategorias'; end if;
  if (select g.nome from public.categories c join public.categories g on g.id = c.pai_id where c.nome = 'Topo de bolo') is distinct from 'Confeitaria' then raise exception 'FALHA: Topo de bolo'; end if;
end $$;
reset role;
