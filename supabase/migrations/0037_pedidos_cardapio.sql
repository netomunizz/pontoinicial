-- Pedidos: a entrega (retirada ou delivery) é decidida quando fica pronto e pode mudar até receber.
-- Cardápio: adicionais (massa, recheio) perguntados ao montar o produto e preços em lote.

do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.vendas'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%retirada%' and pg_get_constraintdef(oid) not like '%taxa_entrega%' loop
    execute format('alter table public.vendas drop constraint %I', c.conname);
  end loop;
  for c in select conname from pg_constraint where conrelid = 'public.produtos'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%servico%' loop
    execute format('alter table public.produtos drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.vendas add constraint vendas_entrega_tipo check (entrega_tipo in ('definir', 'retirada', 'delivery'));
alter table public.vendas alter column entrega_tipo set default 'definir';
-- pedido ainda não entregue nem recebido volta a "a definir"
update public.vendas set entrega_tipo = 'definir' where entrega_tipo = 'retirada' and status <> 'entregue' and recebido_em is null;

alter table public.produtos add constraint produtos_tipo check (tipo in ('produto', 'servico', 'adicional'));
alter table public.produtos add column pede_adicionais boolean not null default false;
grant insert (pede_adicionais), update (pede_adicionais) on public.produtos to authenticated;

-- editar o pedido não mexe na entrega (ela tem a própria função)
create or replace function public.salvar_venda(p_venda uuid, p_dono uuid, p_cliente uuid, p_dia date, p_entrega date, p_descricao text,
  p_acrescimo numeric, p_desconto numeric, p_itens jsonb, p_entrega_tipo text default 'retirada', p_taxa numeric default 0, p_entrega_paga text default 'junto') returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid := privado.meu_household(); v uuid := p_venda; soma numeric(14,2); i jsonb; tipo text := coalesce(p_entrega_tipo, 'definir');
begin
  if auth.uid() is null or h is null then raise exception 'Sem acesso.'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) not between 1 and 50 then raise exception 'Coloque de 1 a 50 itens.'; end if;
  if coalesce(p_acrescimo, 0) < 0 or coalesce(p_desconto, 0) < 0 then raise exception 'Acréscimo e desconto sem sinal.'; end if;
  if p_cliente is not null and not exists (select 1 from clientes where id = p_cliente and household_id = h) then raise exception 'Cliente não encontrado.'; end if;
  if tipo not in ('definir', 'retirada', 'delivery') or coalesce(p_entrega_paga, 'junto') not in ('junto', 'motoboy') then raise exception 'Entrega inválida.'; end if;
  if coalesce(p_taxa, 0) < 0 then raise exception 'Taxa de entrega sem sinal.'; end if;
  select coalesce(sum(round((x->>'valor')::numeric, 2) * (x->>'qtd')::int), 0) into soma from jsonb_array_elements(p_itens) x;
  if soma + coalesce(p_acrescimo, 0) - coalesce(p_desconto, 0) < 0 then raise exception 'O desconto passou do valor da venda.'; end if;
  if v is null then
    insert into vendas (household_id, user_id, dono_id, cliente_id, dia, entrega, descricao, acrescimo, desconto, total, entrega_tipo, taxa_entrega, entrega_paga)
    values (h, auth.uid(), coalesce(p_dono, auth.uid()), p_cliente, coalesce(p_dia, (now() at time zone 'America/Sao_Paulo')::date), p_entrega, nullif(btrim(p_descricao), ''),
            coalesce(p_acrescimo, 0), coalesce(p_desconto, 0), soma + coalesce(p_acrescimo, 0) - coalesce(p_desconto, 0),
            tipo, case when tipo = 'delivery' then coalesce(p_taxa, 0) else 0 end, coalesce(p_entrega_paga, 'junto')) returning id into v;
  else
    if not exists (select 1 from vendas where id = v and household_id = h) then raise exception 'Venda não encontrada.'; end if;
    if exists (select 1 from vendas where id = v and recebido_em is not null) then raise exception 'Venda já recebida: desfaça o recebimento antes de mudar.'; end if;
    update vendas set dono_id = coalesce(p_dono, dono_id), cliente_id = p_cliente, dia = coalesce(p_dia, dia), entrega = p_entrega, descricao = nullif(btrim(p_descricao), ''),
      acrescimo = coalesce(p_acrescimo, 0), desconto = coalesce(p_desconto, 0), total = soma + coalesce(p_acrescimo, 0) - coalesce(p_desconto, 0) where id = v;
    delete from venda_itens where venda_id = v;
  end if;
  for i in select * from jsonb_array_elements(p_itens) loop
    insert into venda_itens (household_id, venda_id, produto_id, nome, valor, qtd)
    values (h, v, nullif(i->>'produto_id', '')::uuid, btrim(i->>'nome'), round((i->>'valor')::numeric, 2), (i->>'qtd')::int);
  end loop;
  return v;
end $$;

create function public.definir_entrega(p_venda uuid, p_tipo text, p_taxa numeric default 0, p_paga text default 'junto') returns void
language plpgsql security definer set search_path = public as $$
declare h uuid := privado.meu_household();
begin
  if auth.uid() is null or h is null then raise exception 'Sem acesso.'; end if;
  if not exists (select 1 from vendas where id = p_venda and household_id = h) then raise exception 'Venda não encontrada.'; end if;
  if exists (select 1 from vendas where id = p_venda and recebido_em is not null) then raise exception 'Venda já recebida: desfaça o recebimento antes de mudar a entrega.'; end if;
  if p_tipo not in ('definir', 'retirada', 'delivery') or coalesce(p_paga, 'junto') not in ('junto', 'motoboy') then raise exception 'Entrega inválida.'; end if;
  if coalesce(p_taxa, 0) < 0 or coalesce(p_taxa, 0) >= 100000 then raise exception 'Taxa de entrega inválida.'; end if;
  update vendas set entrega_tipo = p_tipo, taxa_entrega = case when p_tipo = 'delivery' then round(coalesce(p_taxa, 0), 2) else 0 end,
    entrega_paga = coalesce(p_paga, 'junto') where id = p_venda;
end $$;

-- preços em lote: percentual (10 = +10%) ou valor (5 = +R$ 5), só nos produtos escolhidos do casal
create function public.reajustar_precos(p_produtos uuid[], p_modo text, p_valor numeric) returns integer
language plpgsql security definer set search_path = public as $$
declare h uuid := privado.meu_household(); n integer;
begin
  if auth.uid() is null or h is null then raise exception 'Sem acesso.'; end if;
  if p_modo not in ('percentual', 'valor') or p_valor is null or p_valor = 'NaN'::numeric then raise exception 'Reajuste inválido.'; end if;
  if p_modo = 'percentual' and (p_valor <= -100 or p_valor > 1000) then raise exception 'Percentual fora do limite.'; end if;
  if coalesce(array_length(p_produtos, 1), 0) not between 1 and 500 then raise exception 'Escolha os produtos.'; end if;
  if exists (select 1 from produto_variacoes v join produtos p on p.id = v.produto_id
             where p.id = any(p_produtos) and p.household_id = h
               and (case when p_modo = 'percentual' then round(v.valor * (1 + p_valor / 100), 2) else v.valor + round(p_valor, 2) end) not between 0 and 999999.99) then
    raise exception 'Algum preço ficaria negativo ou alto demais.';
  end if;
  update produto_variacoes v set valor = case when p_modo = 'percentual' then round(v.valor * (1 + p_valor / 100), 2) else v.valor + round(p_valor, 2) end
  from produtos p where p.id = v.produto_id and p.id = any(p_produtos) and p.household_id = h;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.definir_entrega(uuid, text, numeric, text), public.reajustar_precos(uuid[], text, numeric) from public, anon;
grant execute on function public.definir_entrega(uuid, text, numeric, text), public.reajustar_precos(uuid[], text, numeric) to authenticated;

-- datas de cliente "outra" podem repetir todo ano, todo mês ou toda semana
alter table public.empreender_datas add column a_cada text not null default 'ano' check (a_cada in ('ano', 'mes', 'semana'));
grant insert (a_cada), update (a_cada) on public.empreender_datas to authenticated;
