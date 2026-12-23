-- 0004 Despesas da casa: uma despesa paga por um, dividida entre os dois.
-- Anti-duplicidade: o gasto existe UMA vez (a saída ou a compra no cartão de
-- quem pagou). A divisão só registra "parte de cada um" e o saldo entre o casal.
-- O acerto é uma transferência (não é receita nem despesa).

create table public.shared_expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id),          -- quem pagou
  descricao text not null check (char_length(descricao) between 1 and 120),
  valor_total numeric(14,2) not null check (valor_total > 0),
  dia date not null,
  categoria_id uuid references public.categories(id),
  modo text not null check (modo in ('igual','renda','percentual','manual')),
  transacao_id uuid unique references public.transactions(id),
  compra_id uuid unique references public.card_purchases(id),
  estornado_em timestamptz,
  criado_em timestamptz not null default now(),
  check ((transacao_id is null) <> (compra_id is null))
);
create index shared_expenses_household_dia on public.shared_expenses (household_id, dia desc);

create table public.shared_expense_shares (
  despesa_id uuid not null references public.shared_expenses(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  valor numeric(14,2) not null check (valor >= 0),
  primary key (despesa_id, user_id)
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  de_user uuid not null references public.profiles(id),
  para_user uuid not null references public.profiles(id),
  valor numeric(14,2) not null check (valor > 0),
  transferencia_id uuid not null unique,
  criado_em timestamptz not null default now(),
  check (de_user <> para_user)
);

-- crédito de cada um no casal: >0 = o outro deve a ele
create view public.saldo_casal with (security_invoker = true) as
  with mov as (
    select e.household_id, e.user_id, e.valor_total as v from public.shared_expenses e where e.estornado_em is null
    union all
    select s.household_id, s.user_id, -s.valor from public.shared_expense_shares s
      join public.shared_expenses e on e.id = s.despesa_id where e.estornado_em is null
    union all
    select st.household_id, st.de_user, st.valor from public.settlements st
      where exists (select 1 from public.transactions t where t.transferencia_id = st.transferencia_id and t.estornado_em is null)
    union all
    select st.household_id, st.para_user, -st.valor from public.settlements st
      where exists (select 1 from public.transactions t where t.transferencia_id = st.transferencia_id and t.estornado_em is null))
  select m.household_id, m.user_id, sum(m.v)::numeric(14,2) as credito
  from mov m group by 1, 2;

-- divide p_total em centavos pelos pesos; o resto do arredondamento fica com quem pagou
create or replace function privado.dividir(p_total numeric, p_pesos jsonb, p_pagador uuid) returns jsonb
language plpgsql immutable as $$
declare soma numeric := 0; k text; out jsonb := '{}'; acc numeric := 0; v numeric;
begin
  for k in select jsonb_object_keys(p_pesos) loop soma := soma + (p_pesos->>k)::numeric; end loop;
  if soma <= 0 then raise exception 'pesos inválidos'; end if;
  for k in select jsonb_object_keys(p_pesos) loop
    v := trunc(p_total * (p_pesos->>k)::numeric / soma, 2);
    out := out || jsonb_build_object(k, v); acc := acc + v;
  end loop;
  return out || jsonb_build_object(p_pagador::text, (out->>p_pagador::text)::numeric + (p_total - acc));
end $$;

create or replace function public.criar_despesa_casa(p_descricao text, p_valor numeric, p_dia date, p_modo text,
  p_conta uuid default null, p_cartao uuid default null, p_parcelas int default 1,
  p_categoria uuid default null, p_partes jsonb default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid := privado.meu_household(); membros uuid[]; pesos jsonb := '{}'; partes jsonb; m uuid;
        renda numeric; t uuid; c uuid; d uuid; soma numeric := 0;
begin
  if h is null then raise exception 'sem grupo'; end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  select array_agg(user_id order by entrou_em) into membros from household_members where household_id = h;
  if array_length(membros, 1) < 2 then raise exception 'convide seu par antes de dividir despesas'; end if;

  if p_modo = 'igual' then
    foreach m in array membros loop pesos := pesos || jsonb_build_object(m::text, 1); end loop;
    partes := privado.dividir(p_valor, pesos, auth.uid());
  elsif p_modo = 'renda' then
    -- renda = entradas (não estornadas) dos 90 dias antes da despesa
    foreach m in array membros loop
      select coalesce(sum(valor), 0) into renda from transactions
      where user_id = m and household_id = h and tipo = 'entrada' and estornado_em is null and dia > p_dia - 90 and dia <= p_dia;
      pesos := pesos || jsonb_build_object(m::text, renda);
    end loop;
    if (select sum(value::numeric) from jsonb_each_text(pesos)) <= 0 then raise exception 'sem renda registrada nos últimos 90 dias: use outro modo'; end if;
    partes := privado.dividir(p_valor, pesos, auth.uid());
  elsif p_modo = 'percentual' then
    if p_partes is null then raise exception 'informe os percentuais'; end if;
    foreach m in array membros loop
      if not (p_partes ? m::text) or (p_partes->>m::text)::numeric < 0 then raise exception 'percentual inválido'; end if;
      soma := soma + (p_partes->>m::text)::numeric;
      pesos := pesos || jsonb_build_object(m::text, (p_partes->>m::text)::numeric);
    end loop;
    if soma <> 100 then raise exception 'os percentuais precisam somar 100'; end if;
    partes := privado.dividir(p_valor, pesos, auth.uid());
  elsif p_modo = 'manual' then
    if p_partes is null then raise exception 'informe os valores'; end if;
    foreach m in array membros loop
      if not (p_partes ? m::text) or (p_partes->>m::text)::numeric < 0
         or (p_partes->>m::text)::numeric <> round((p_partes->>m::text)::numeric, 2) then raise exception 'valor manual inválido'; end if;
      soma := soma + (p_partes->>m::text)::numeric;
    end loop;
    if soma <> p_valor then raise exception 'as partes precisam somar o total'; end if;
    partes := p_partes;
  else
    raise exception 'modo inválido';
  end if;

  -- o gasto em si (uma vez só), na conta ou no cartão de quem pagou
  if (p_conta is null) = (p_cartao is null) then raise exception 'escolha a conta OU o cartão'; end if;
  if p_conta is not null then
    t := public.lancar(p_conta, 'saida', p_valor, p_dia, p_descricao, p_categoria, 'Despesa da casa');
  else
    c := public.comprar_cartao(p_cartao, p_descricao, p_valor, coalesce(p_parcelas, 1), p_dia, p_categoria);
  end if;

  insert into shared_expenses (household_id, user_id, descricao, valor_total, dia, categoria_id, modo, transacao_id, compra_id)
  values (h, auth.uid(), trim(p_descricao), p_valor, p_dia, p_categoria, p_modo, t, c) returning id into d;
  foreach m in array membros loop
    insert into shared_expense_shares (despesa_id, household_id, user_id, valor) values (d, h, m, (partes->>m::text)::numeric);
  end loop;
  if (select sum(valor) from shared_expense_shares where despesa_id = d) <> p_valor then raise exception 'divisão não fecha'; end if;
  return d;
end $$;

create or replace function public.estornar_despesa_casa(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e shared_expenses;
begin
  select * into e from shared_expenses where id = p_id and household_id = privado.meu_household() for update;
  if e.id is null or e.estornado_em is not null then raise exception 'despesa não encontrada ou já estornada'; end if;
  if e.user_id <> auth.uid() then raise exception 'só quem pagou pode estornar'; end if;
  update shared_expenses set estornado_em = now() where id = e.id;
  if e.transacao_id is not null then
    update transactions set estornado_em = now(), estornado_por = auth.uid() where id = e.transacao_id and estornado_em is null;
  else
    update card_purchases set estornado_em = now() where id = e.compra_id and estornado_em is null;
  end if;
end $$;

-- acerto entre o casal = transferência da minha conta para a conta do outro
create or replace function public.acertar(p_origem uuid, p_destino uuid, p_valor numeric, p_dia date default current_date) returns uuid
language plpgsql security definer set search_path = public as $$
declare dono uuid; t uuid;
begin
  select user_id into dono from accounts where id = p_destino and household_id = privado.meu_household();
  if dono is null or dono = auth.uid() then raise exception 'escolha uma conta do seu par'; end if;
  t := public.transferir(p_origem, p_destino, p_valor, p_dia, 'Acerto da casa');
  insert into settlements (household_id, de_user, para_user, valor, transferencia_id)
  values (privado.meu_household(), auth.uid(), dono, p_valor, t);
  return t;
end $$;

-- estornar direto um lançamento/compra de despesa da casa deixaria a divisão órfã: bloquear
create or replace function public.estornar(p_transacao uuid) returns void
language plpgsql security definer set search_path = public as $$
declare tr transactions;
begin
  select * into tr from transactions where id = p_transacao and household_id = privado.meu_household();
  if tr.id is null then raise exception 'lançamento não encontrado'; end if;
  if tr.user_id <> auth.uid() then raise exception 'só o autor pode estornar'; end if;
  if tr.estornado_em is not null then raise exception 'já estornado'; end if;
  if exists (select 1 from bills where transacao_id = tr.id and status = 'paga') then
    raise exception 'lançamento de conta paga: desfaça o pagamento da conta';
  end if;
  if exists (select 1 from shared_expenses where transacao_id = tr.id and estornado_em is null) then
    raise exception 'é uma despesa da casa: estorne pela aba Casa';
  end if;
  update transactions set estornado_em = now(), estornado_por = auth.uid()
  where id = tr.id or (tr.transferencia_id is not null and transferencia_id = tr.transferencia_id);
end $$;

create or replace function public.estornar_compra(p_compra uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from shared_expenses where compra_id = p_compra and estornado_em is null) then
    raise exception 'é uma despesa da casa: estorne pela aba Casa';
  end if;
  update card_purchases set estornado_em = now()
  where id = p_compra and household_id = privado.meu_household() and user_id = auth.uid() and estornado_em is null;
  if not found then raise exception 'compra não encontrada ou já estornada'; end if;
end $$;

-- auditoria, RLS e privilégios
create trigger auditar after insert or update or delete on public.shared_expenses for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.settlements for each row execute function privado.auditar();
alter table public.shared_expenses enable row level security;
alter table public.shared_expense_shares enable row level security;
alter table public.settlements enable row level security;
create policy ver on public.shared_expenses for select to authenticated using (household_id = privado.meu_household());
create policy ver on public.shared_expense_shares for select to authenticated using (household_id = privado.meu_household());
create policy ver on public.settlements for select to authenticated using (household_id = privado.meu_household());

revoke all on public.shared_expenses, public.shared_expense_shares, public.settlements, public.saldo_casal from anon;
revoke insert, update, delete, truncate, references, trigger on public.shared_expenses, public.shared_expense_shares, public.settlements, public.saldo_casal from authenticated;
grant select on public.saldo_casal to authenticated;
revoke execute on function privado.dividir(numeric, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.criar_despesa_casa, public.estornar_despesa_casa, public.acertar, public.estornar, public.estornar_compra from public, anon;
grant execute on function public.criar_despesa_casa, public.estornar_despesa_casa, public.acertar, public.estornar, public.estornar_compra to authenticated;
