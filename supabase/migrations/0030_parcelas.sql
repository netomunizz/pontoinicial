-- conta parcelada mostra 1/10, 5/6. Fixas de todo mês e de valor variável (aluguel, água) não têm número.
alter table public.bills add column parcela int, add column parcelas int,
  add constraint bills_parcela check ((parcela is null) = (parcelas is null) and (parcela is null or (parcela >= 1 and parcela <= parcelas and parcelas <= 120)));

-- as que já foram lançadas de uma vez
update public.bills b set parcela = x.k, parcelas = x.n from (
  select id, row_number() over w as k, count(*) over (partition by household_id, criado_em, descricao) as n from public.bills
   where status <> 'cancelada' and recorrencia_id is null and cobranca_de is null and not variavel
  window w as (partition by household_id, criado_em, descricao order by vencimento, id)) x
 where b.id = x.id and x.n between 2 and 60;

drop function public.criar_contas_mensais(text, numeric, date, int, uuid, boolean);
-- p_vezes = quantas faltam; p_primeira = número da próxima parcela (5 com 2 vezes = 5/6 e 6/6)
create function public.criar_contas_mensais(p_descricao text, p_valor numeric, p_vencimento date, p_vezes int,
  p_categoria uuid default null, p_variavel boolean default false, p_primeira int default 1) returns integer
language plpgsql security definer set search_path = public as $$
declare i int; de int; num boolean;
begin
  if privado.meu_household() is null then raise exception 'sem grupo'; end if;
  if p_vezes is null or p_vezes not between 1 and 60 then raise exception 'quantidade de meses entre 1 e 60'; end if;
  if p_primeira is null or p_primeira not between 1 and 60 then raise exception 'número da parcela entre 1 e 60'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'valor inválido'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  de := p_primeira - 1 + p_vezes; num := de > 1 and not coalesce(p_variavel, false);
  for i in 0 .. p_vezes - 1 loop
    insert into bills (household_id, user_id, descricao, valor, vencimento, categoria_id, compartilhada, variavel, parcela, parcelas)
    values (privado.meu_household(), auth.uid(), trim(p_descricao), p_valor, (p_vencimento + make_interval(months => i))::date,
            p_categoria, true, coalesce(p_variavel, false), case when num then p_primeira + i end, case when num then de end);
  end loop;
  return p_vezes;
end $$;

-- edita como sempre e acerta o número: esta vira p_parcela, as próximas seguem a conta. Sem número = não é parcelada.
create function public.editar_conta_parcela(p_bill uuid, p_descricao text, p_valor numeric, p_vencimento date, p_categoria uuid,
  p_variavel boolean, p_proximas boolean, p_parcela int, p_parcelas int) returns integer
language plpgsql security definer set search_path = public as $$
declare b bills; ids uuid[]; n int;
begin
  b := privado.conta_pendente(p_bill, coalesce(p_proximas, false));
  ids := array[b.id];
  if p_proximas then ids := ids || array(select p.id from privado.proximas_contas(b) q(id) join bills p on p.id = q.id order by p.vencimento, p.id); end if;
  if (p_parcela is null) <> (p_parcelas is null) or p_parcela < 1 or p_parcela > p_parcelas or p_parcelas > 120 then raise exception 'confira a parcela, por exemplo 5 de 6'; end if;
  if p_parcela + array_length(ids, 1) - 1 > p_parcelas then
    raise exception 'desta conta em diante há % lançadas, e de % até % só cabem %', array_length(ids, 1), p_parcela, p_parcelas, p_parcelas - p_parcela + 1; end if;
  n := public.editar_conta(p_bill, p_descricao, p_valor, p_vencimento, p_categoria, p_variavel, p_proximas);
  update bills x set parcela = case when p_variavel then null else p_parcela + k.o::int - 1 end, parcelas = case when p_variavel then null else p_parcelas end
    from unnest(ids) with ordinality k(id, o) where x.id = k.id;
  return n;
end $$;

revoke execute on function public.criar_contas_mensais(text, numeric, date, int, uuid, boolean, int), public.editar_conta_parcela(uuid, text, numeric, date, uuid, boolean, boolean, int, int) from public, anon;
grant execute on function public.criar_contas_mensais(text, numeric, date, int, uuid, boolean, int), public.editar_conta_parcela(uuid, text, numeric, date, uuid, boolean, boolean, int, int) to authenticated;
