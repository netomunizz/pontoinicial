-- contas pendentes iguais (lançadas juntas, uma por mês) que vencem depois desta
create function privado.proximas_contas(b public.bills) returns setof uuid
language sql stable security definer set search_path = public as $$
  select x.id from bills x
   where x.household_id = b.household_id and x.id <> b.id and x.status = 'pendente' and x.vencimento > b.vencimento
     and x.cobranca_de is null and x.descricao = b.descricao and x.categoria_id is not distinct from b.categoria_id
     and x.recorrencia_id is not distinct from b.recorrencia_id;
$$;

create function privado.conta_pendente(p_bill uuid, p_proximas boolean) returns public.bills
language plpgsql security definer set search_path = public as $$
declare b bills;
begin
  select * into b from bills where id = p_bill and household_id = privado.meu_household() for update;
  if b.id is null then raise exception 'conta não encontrada'; end if;
  if b.status <> 'pendente' then raise exception 'conta já está %', b.status; end if;
  if p_proximas and b.cobranca_de is not null then raise exception 'esta conta vem de Categorias: mude lá para valer em todos os meses'; end if;
  return b;
end $$;

create function public.editar_conta(p_bill uuid, p_descricao text, p_valor numeric, p_vencimento date, p_categoria uuid default null,
  p_variavel boolean default false, p_proximas boolean default false) returns integer
language plpgsql security definer set search_path = public as $$
declare b bills; x bills; ids uuid[]; i uuid; meses int; n int := 0; m0 date := date_trunc('month', p_vencimento)::date; novo date;
begin
  b := privado.conta_pendente(p_bill, coalesce(p_proximas, false));
  if p_descricao is null or char_length(trim(p_descricao)) not between 1 and 120 then raise exception 'descrição inválida'; end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  if p_vencimento is null or p_vencimento not between date '2000-01-01' and current_date + 3700 then raise exception 'vencimento inválido'; end if;
  if p_categoria is distinct from b.categoria_id then perform privado.exigir_categoria(p_categoria, 'despesa'); end if;
  ids := array[b.id];
  if p_proximas then ids := ids || array(select privado.proximas_contas(b)); end if;
  meses := (extract(year from p_vencimento) - extract(year from b.vencimento)) * 12 + extract(month from p_vencimento) - extract(month from b.vencimento);
  foreach i in array ids loop
    select * into x from bills where id = i for update;
    novo := case when i = b.id then p_vencimento
      else privado.dia_do_mes((date_trunc('month', x.vencimento) + make_interval(months => meses))::date, extract(day from p_vencimento)::int) end;
    update bills set descricao = trim(p_descricao), valor = p_valor, vencimento = novo, categoria_id = p_categoria, variavel = coalesce(p_variavel, false),
      recorrencia_id = case when novo = vencimento then recorrencia_id end where id = i;
    -- conta repetida que mudou de dia: marca o dia antigo como cancelado, senão ela nasceria de novo
    if x.recorrencia_id is not null and novo <> x.vencimento then
      insert into bills (household_id, user_id, descricao, valor, vencimento, categoria_id, recorrencia_id, compartilhada, status)
      values (x.household_id, x.user_id, x.descricao, x.valor, x.vencimento, x.categoria_id, x.recorrencia_id, true, 'cancelada');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.apagar_conta(p_bill uuid, p_proximas boolean default false) returns integer
language plpgsql security definer set search_path = public as $$
declare b bills; n int;
begin
  b := privado.conta_pendente(p_bill, coalesce(p_proximas, false));
  update bills set status = 'cancelada' where id = b.id or (p_proximas and id in (select privado.proximas_contas(b)));
  get diagnostics n = row_count;
  return n;
end $$;

-- paga várias contas e faturas de uma vez: ou todas, ou nenhuma
create function public.pagar_varias(p_contas jsonb, p_faturas jsonb, p_conta uuid default null, p_dia date default current_date) returns integer
language plpgsql security invoker set search_path = public as $$
declare x jsonb; n int := 0;
begin
  if jsonb_array_length(coalesce(p_contas, '[]')) + jsonb_array_length(coalesce(p_faturas, '[]')) not between 1 and 100 then raise exception 'escolha de 1 a 100 contas'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_contas, '[]')) loop
    if x ->> 'valor' is not null then perform public.ajustar_valor_conta((x ->> 'id')::uuid, (x ->> 'valor')::numeric);
    elsif exists (select 1 from bills where id = (x ->> 'id')::uuid and variavel) then raise exception 'informe o valor das contas a confirmar'; end if;
    perform public.pagar_conta((x ->> 'id')::uuid, p_conta, p_dia); n := n + 1;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p_faturas, '[]')) loop
    perform public.pagar_fatura((x ->> 'cartao')::uuid, (x ->> 'competencia')::date, p_conta, null, p_dia); n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function privado.proximas_contas(public.bills), privado.conta_pendente(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.editar_conta(uuid, text, numeric, date, uuid, boolean, boolean), public.apagar_conta(uuid, boolean), public.pagar_varias(jsonb, jsonb, uuid, date) from public, anon;
grant execute on function public.editar_conta(uuid, text, numeric, date, uuid, boolean, boolean), public.apagar_conta(uuid, boolean), public.pagar_varias(jsonb, jsonb, uuid, date) to authenticated;
