-- uma compra só, repartida em categorias: cada parte é um lançamento e todas têm o mesmo divisao_id
alter table public.transactions add column divisao_id uuid;
alter table public.card_purchases add column divisao_id uuid;
create index transactions_divisao on public.transactions (divisao_id) where divisao_id is not null;
create index card_purchases_divisao on public.card_purchases (divisao_id) where divisao_id is not null;

create function public.lancar_dividido(p_pessoa uuid, p_tipo text, p_alvo uuid, p_total numeric, p_dia date, p_partes jsonb, p_parcelas int default 1) returns uuid
language plpgsql security definer set search_path = public as $$
declare d uuid := gen_random_uuid(); x jsonb; t uuid; soma numeric := 0; ids uuid[] := '{}'; resto int[] := '{}'; v numeric; k int; i int; falta int; base numeric; n int;
begin
  if jsonb_typeof(p_partes) is distinct from 'array' or jsonb_array_length(p_partes) not between 2 and 10 then raise exception 'divida em 2 a 10 partes'; end if;
  if p_tipo is null or p_tipo not in ('saida', 'entrada', 'cartao') then raise exception 'tipo inválido'; end if;
  if p_dia is null then raise exception 'data inválida'; end if;
  for x in select * from jsonb_array_elements(p_partes) loop
    v := (x ->> 'valor')::numeric;
    if v is null or v <= 0 or v <> round(v, 2) then raise exception 'valor inválido'; end if;
    if nullif(trim(x ->> 'descricao'), '') is null then raise exception 'informe a descrição de cada parte'; end if;
    if p_tipo = 'cartao' then
      t := public.comprar_cartao(p_alvo, x ->> 'descricao', v, p_parcelas, p_dia, nullif(x ->> 'categoria', '')::uuid);
      update card_purchases set divisao_id = d, responsavel_id = p_pessoa where id = t;
      resto := resto || ((v - trunc(v / p_parcelas, 2) * p_parcelas) * 100)::int;
    else
      t := public.lancar(p_alvo, p_tipo, v, p_dia, x ->> 'descricao', nullif(x ->> 'categoria', '')::uuid);
      update transactions set divisao_id = d, responsavel_id = p_pessoa where id = t;
    end if;
    ids := ids || t; soma := soma + v;
  end loop;
  if p_total is null or soma <> p_total then raise exception 'as partes somam %, mas a compra foi de %', soma, p_total; end if;
  -- parcelado: a soma das partes em cada mês fica igual à parcela que a loja cobra, até o último centavo
  if p_tipo = 'cartao' and p_parcelas > 1 then
    base := trunc(p_total / p_parcelas, 2);
    select coalesce(sum(trunc((e ->> 'valor')::numeric / p_parcelas, 2)), 0) into v from jsonb_array_elements(p_partes) e;
    for k in 1 .. array_length(ids, 1) loop
      update installments set valor = trunc((select valor_total from card_purchases where id = ids[k]) / p_parcelas, 2) where compra_id = ids[k];
    end loop;
    k := 1;
    for i in 1 .. p_parcelas loop
      falta := ((base - v + case when i = 1 then p_total - base * p_parcelas else 0 end) * 100)::int;
      while falta > 0 loop
        if resto[k] = 0 then k := k + 1; continue; end if;
        n := least(falta, resto[k]);
        update installments set valor = valor + n / 100.0 where compra_id = ids[k] and numero = i;
        resto[k] := resto[k] - n; falta := falta - n;
      end loop;
    end loop;
  end if;
  return d;
end $$;

-- apaga a compra dividida inteira: todas as partes, ou nenhuma
create function public.estornar_divisao(p_divisao uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare t uuid; n int := 0;
begin
  for t in select id from transactions where divisao_id = p_divisao and household_id = privado.meu_household() and estornado_em is null loop
    perform public.estornar(t); n := n + 1;
  end loop;
  for t in select id from card_purchases where divisao_id = p_divisao and household_id = privado.meu_household() and estornado_em is null loop
    perform public.estornar_compra(t); n := n + 1;
  end loop;
  if n = 0 then raise exception 'compra não encontrada ou já apagada'; end if;
  return n;
end $$;

revoke execute on function public.lancar_dividido(uuid, text, uuid, numeric, date, jsonb, int), public.estornar_divisao(uuid) from public, anon;
grant execute on function public.lancar_dividido(uuid, text, uuid, numeric, date, jsonb, int), public.estornar_divisao(uuid) to authenticated;
