alter table public.categories add column valor_ate date;
alter table public.fornecedores add column valor_ate date;
grant update (valor_ate) on public.categories to authenticated;
grant insert (valor_ate), update (valor_ate) on public.fornecedores to authenticated;

drop function privado.gerar_cobranca(uuid, uuid, uuid, text, text, numeric, int, date);
drop function privado.acertar_cobranca(uuid, uuid, uuid, text, text, numeric, int, date);
create function privado.gerar_cobranca(p_de uuid, h uuid, p_cat uuid, p_desc text, p_forn text, p_valor numeric, p_dia int, p_desde date, p_ate date) returns void
language plpgsql security definer set search_path = public as $$
declare i int; m date; v date; ini date := greatest(privado.hoje(), coalesce(p_desde, privado.hoje()));
begin
  for i in 0 .. 12 loop
    m := (date_trunc('month', privado.hoje()) + make_interval(months => i))::date;
    v := privado.dia_do_mes(m, p_dia);
    continue when v < ini;
    continue when exists (select 1 from bills b where b.household_id = h and b.categoria_id = p_cat and b.cobranca_de is null and b.status <> 'cancelada'
      and b.vencimento >= m and b.vencimento < (m + interval '1 month')::date
      and (p_forn is null or position(lower(p_forn) in lower(b.descricao)) > 0
        or not exists (select 1 from fornecedores f where f.categoria_id = p_cat and position(lower(f.nome) in lower(b.descricao)) > 0)));
    insert into bills (household_id, user_id, descricao, valor, vencimento, categoria_id, compartilhada, variavel, cobranca_de, cobranca_mes)
    values (h, auth.uid(), p_desc, case when p_valor is null or m > p_ate then 1 else p_valor end, v, p_cat, true, p_valor is null or coalesce(m > p_ate, false), p_de, m)
    on conflict (cobranca_de, cobranca_mes) where cobranca_de is not null do nothing;
  end loop;
end $$;

create function privado.acertar_cobranca(p_de uuid, h uuid, p_cat uuid, p_desc text, p_forn text, p_valor numeric, p_dia int, p_desde date, p_ate date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_dia is null then
    delete from bills where cobranca_de = p_de and status = 'pendente' and vencimento >= privado.hoje();
    return;
  end if;
  update bills set descricao = p_desc, valor = case when p_valor is null or cobranca_mes > p_ate then 1 else p_valor end, variavel = p_valor is null or coalesce(cobranca_mes > p_ate, false),
      vencimento = case when privado.dia_do_mes(cobranca_mes, p_dia) >= privado.hoje() then privado.dia_do_mes(cobranca_mes, p_dia) else vencimento end
   where cobranca_de = p_de and status = 'pendente' and (vencimento >= privado.hoje() or variavel);
  if auth.uid() is not null then perform privado.gerar_cobranca(p_de, h, p_cat, p_desc, p_forn, p_valor, p_dia, p_desde, p_ate); end if;
end $$;

create or replace function privado.cobranca_fornecedor() returns trigger
language plpgsql security definer set search_path = public as $$
declare c categories; r fornecedores;
begin
  if tg_op = 'DELETE' then
    perform privado.acertar_cobranca(old.id, null, null, null, null, null, null, null, null);
    return old;
  end if;
  r := new;
  select * into c from categories where id = r.categoria_id;
  if r.dia_vencimento is not null and c.tipo <> 'despesa' then raise exception 'só categoria de gasto pode ser cobrada todo mês'; end if;
  if tg_op = 'INSERT' and r.dia_vencimento is null then return r; end if;
  perform privado.acertar_cobranca(r.id, c.household_id, c.id, c.nome || ' – ' || r.nome, r.nome, coalesce(r.valor_fixo, c.valor_fixo), case when c.ativa then r.dia_vencimento end, r.cobrar_desde, case when r.valor_fixo is null then c.valor_ate else r.valor_ate end);
  return r;
end $$;

create or replace function privado.cobranca_categoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare f fornecedores;
begin
  if tg_op = 'INSERT' and new.dia_vencimento is null then return new; end if;
  perform privado.acertar_cobranca(new.id, new.household_id, new.id, new.nome, null, new.valor_fixo, case when new.ativa then new.dia_vencimento end, new.cobrar_desde, new.valor_ate);
  for f in select * from fornecedores where categoria_id = new.id and dia_vencimento is not null loop
    perform privado.acertar_cobranca(f.id, new.household_id, new.id, new.nome || ' – ' || f.nome, f.nome, coalesce(f.valor_fixo, new.valor_fixo), case when new.ativa then f.dia_vencimento end, f.cobrar_desde, case when f.valor_fixo is null then new.valor_ate else f.valor_ate end);
  end loop;
  return new;
end $$;
drop trigger cobranca on public.categories;
create trigger cobranca after insert or update of nome, valor_fixo, valor_ate, dia_vencimento, cobrar_desde, ativa on public.categories for each row execute function privado.cobranca_categoria();

create or replace function public.renovar_cobrancas() returns void
language plpgsql security definer set search_path = public as $$
declare c categories; f fornecedores; h uuid := privado.meu_household();
begin
  if h is null then return; end if;
  for c in select * from categories where household_id = h and ativa loop
    if c.dia_vencimento is not null then
      perform privado.gerar_cobranca(c.id, h, c.id, c.nome, null, c.valor_fixo, c.dia_vencimento, c.cobrar_desde, c.valor_ate);
    end if;
    for f in select * from fornecedores where categoria_id = c.id and dia_vencimento is not null loop
      perform privado.gerar_cobranca(f.id, h, c.id, c.nome || ' – ' || f.nome, f.nome, coalesce(f.valor_fixo, c.valor_fixo), f.dia_vencimento, f.cobrar_desde, case when f.valor_fixo is null then c.valor_ate else f.valor_ate end);
    end loop;
  end loop;
end $$;
revoke execute on function privado.gerar_cobranca(uuid, uuid, uuid, text, text, numeric, int, date, date), privado.acertar_cobranca(uuid, uuid, uuid, text, text, numeric, int, date, date) from public, anon, authenticated;
