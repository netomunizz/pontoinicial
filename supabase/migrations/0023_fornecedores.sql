alter table public.categories add column valor_fixo numeric(14,2);
alter table public.categories add column dia_vencimento smallint;
alter table public.categories add column cobrar_desde date;
alter table public.categories add constraint categories_dia_vencimento check (dia_vencimento is null or (dia_vencimento between 1 and 31 and tipo = 'despesa'));
alter table public.categories add constraint categories_valor_fixo check (valor_fixo is null or valor_fixo > 0);
grant update (valor_fixo, dia_vencimento, cobrar_desde) on public.categories to authenticated;

create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  categoria_id uuid not null references public.categories(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 40),
  valor_fixo numeric(14,2) check (valor_fixo is null or valor_fixo > 0),
  dia_vencimento smallint check (dia_vencimento is null or dia_vencimento between 1 and 31),
  cobrar_desde date,
  criado_em timestamptz not null default now()
);
create unique index fornecedores_nome on public.fornecedores (categoria_id, lower(btrim(nome)));
create index fornecedores_household on public.fornecedores (household_id);
create trigger auditar after insert or update or delete on public.fornecedores for each row execute function privado.auditar();

alter table public.fornecedores enable row level security;
create policy ver on public.fornecedores for select to authenticated using (household_id = privado.meu_household());
create policy escrever on public.fornecedores for all to authenticated
  using (household_id = privado.meu_household())
  with check (household_id = privado.meu_household()
    and exists (select 1 from public.categories c where c.id = categoria_id and c.household_id = privado.meu_household()));
revoke all on public.fornecedores from anon, authenticated;
grant select, delete on public.fornecedores to authenticated;
grant insert (categoria_id, nome, valor_fixo, dia_vencimento, cobrar_desde), update (nome, valor_fixo, dia_vencimento, cobrar_desde) on public.fornecedores to authenticated;

alter table public.bills add column cobranca_de uuid;
alter table public.bills add column cobranca_mes date;
create unique index bills_cobranca on public.bills (cobranca_de, cobranca_mes) where cobranca_de is not null;

create function privado.hoje() returns date language sql stable set search_path = public as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function privado.dia_do_mes(m date, d int) returns date language sql immutable set search_path = public as $$
  select m + least(d, extract(day from m + interval '1 month' - interval '1 day')::int) - 1
$$;

create function privado.gerar_cobranca(p_de uuid, h uuid, p_cat uuid, p_desc text, p_forn text, p_valor numeric, p_dia int, p_desde date) returns void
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
    values (h, auth.uid(), p_desc, coalesce(p_valor, 1), v, p_cat, true, p_valor is null, p_de, m)
    on conflict (cobranca_de, cobranca_mes) where cobranca_de is not null do nothing;
  end loop;
end $$;

create function privado.acertar_cobranca(p_de uuid, h uuid, p_cat uuid, p_desc text, p_forn text, p_valor numeric, p_dia int, p_desde date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_dia is null then
    delete from bills where cobranca_de = p_de and status = 'pendente' and vencimento >= privado.hoje();
    return;
  end if;
  update bills set descricao = p_desc, valor = coalesce(p_valor, 1), variavel = p_valor is null,
      vencimento = case when privado.dia_do_mes(cobranca_mes, p_dia) >= privado.hoje() then privado.dia_do_mes(cobranca_mes, p_dia) else vencimento end
   where cobranca_de = p_de and status = 'pendente' and vencimento >= privado.hoje();
  if auth.uid() is not null then perform privado.gerar_cobranca(p_de, h, p_cat, p_desc, p_forn, p_valor, p_dia, p_desde); end if;
end $$;

create function privado.cobranca_fornecedor() returns trigger
language plpgsql security definer set search_path = public as $$
declare c categories; r fornecedores;
begin
  if tg_op = 'DELETE' then
    perform privado.acertar_cobranca(old.id, null, null, null, null, null, null, null);
    return old;
  end if;
  r := new;
  select * into c from categories where id = r.categoria_id;
  if r.dia_vencimento is not null and c.tipo <> 'despesa' then raise exception 'só categoria de gasto pode ser cobrada todo mês'; end if;
  if tg_op = 'INSERT' and r.dia_vencimento is null then return r; end if;
  perform privado.acertar_cobranca(r.id, c.household_id, c.id, c.nome || ' – ' || r.nome, r.nome, coalesce(r.valor_fixo, c.valor_fixo), case when c.ativa then r.dia_vencimento end, r.cobrar_desde);
  return r;
end $$;
create trigger cobranca after insert or update or delete on public.fornecedores for each row execute function privado.cobranca_fornecedor();

create function privado.cobranca_categoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare f fornecedores;
begin
  if tg_op = 'INSERT' and new.dia_vencimento is null then return new; end if;
  perform privado.acertar_cobranca(new.id, new.household_id, new.id, new.nome, null, new.valor_fixo, case when new.ativa then new.dia_vencimento end, new.cobrar_desde);
  for f in select * from fornecedores where categoria_id = new.id and dia_vencimento is not null loop
    perform privado.acertar_cobranca(f.id, new.household_id, new.id, new.nome || ' – ' || f.nome, f.nome, coalesce(f.valor_fixo, new.valor_fixo), case when new.ativa then f.dia_vencimento end, f.cobrar_desde);
  end loop;
  return new;
end $$;
create trigger cobranca after insert or update of nome, valor_fixo, dia_vencimento, cobrar_desde, ativa on public.categories for each row execute function privado.cobranca_categoria();

create function public.renovar_cobrancas() returns void
language plpgsql security definer set search_path = public as $$
declare c categories; f fornecedores; h uuid := privado.meu_household();
begin
  if h is null then return; end if;
  for c in select * from categories where household_id = h and ativa loop
    if c.dia_vencimento is not null then
      perform privado.gerar_cobranca(c.id, h, c.id, c.nome, null, c.valor_fixo, c.dia_vencimento, c.cobrar_desde);
    end if;
    for f in select * from fornecedores where categoria_id = c.id and dia_vencimento is not null loop
      perform privado.gerar_cobranca(f.id, h, c.id, c.nome || ' – ' || f.nome, f.nome, coalesce(f.valor_fixo, c.valor_fixo), f.dia_vencimento, f.cobrar_desde);
    end loop;
  end loop;
end $$;
revoke execute on function public.renovar_cobrancas() from public, anon;
grant execute on function public.renovar_cobrancas() to authenticated;

create function privado.separar_fornecedores(h uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c categories; n text; q text;
begin
  for c in select * from categories where household_id = h and nome in ('Água – Embasa', 'Luz – Coelba', 'Internet – FBNet', 'Seguro veicular – Protege') loop
    n := split_part(c.nome, ' – ', 1); q := split_part(c.nome, ' – ', 2);
    continue when exists (select 1 from categories x where x.household_id = h and x.tipo = c.tipo and lower(x.nome) = lower(n));
    update categories set nome = n where id = c.id;
    insert into fornecedores (household_id, categoria_id, nome) values (h, c.id, q) on conflict do nothing;
  end loop;
end $$;
select privado.separar_fornecedores(id) from public.households;
alter function privado.semear_favoritos(uuid) rename to semear_favoritos_base;
create function privado.semear_favoritos(h uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform privado.semear_favoritos_base(h);
  perform privado.separar_fornecedores(h);
end $$;
revoke execute on function privado.hoje(), privado.dia_do_mes(date, int), privado.gerar_cobranca(uuid, uuid, uuid, text, text, numeric, int, date),
  privado.acertar_cobranca(uuid, uuid, uuid, text, text, numeric, int, date), privado.cobranca_fornecedor(), privado.cobranca_categoria(),
  privado.separar_fornecedores(uuid), privado.semear_favoritos(uuid) from public, anon, authenticated;
