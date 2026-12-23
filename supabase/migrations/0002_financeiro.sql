-- 0002 Financeiro (parte 1): categorias, contas, lançamentos,
-- transferências, estorno, saldos, contas a pagar e recorrências.
-- Regras: NUMERIC(14,2); escrita SÓ por funções (transação única);
-- transferência não é receita nem despesa; nada é apagado (estorno).

-- categorias
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  tipo text not null check (tipo in ('receita', 'despesa')),
  nome text not null check (char_length(nome) between 1 and 40),
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (household_id, tipo, nome)
);

create or replace function privado.semear_categorias(h uuid) returns void
language sql security definer set search_path = public as $$
  insert into categories (household_id, tipo, nome)
  select h, t, n from (values
    ('receita','Salário'),('receita','Renda extra'),('receita','Serviços'),('receita','Investimentos'),('receita','Outros'),
    ('despesa','Alimentação'),('despesa','Moradia'),('despesa','Transporte'),('despesa','Saúde'),('despesa','Educação'),
    ('despesa','Lazer'),('despesa','Compras'),('despesa','Assinaturas'),('despesa','Veículos'),('despesa','Dívidas'),('despesa','Outros')
  ) v(t, n)
  on conflict do nothing
$$;

-- criar_household passa a semear as categorias
create or replace function public.criar_household(p_nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  if exists (select 1 from household_members where user_id = auth.uid()) then
    raise exception 'você já faz parte de um grupo';
  end if;
  insert into households (nome) values (trim(p_nome)) returning id into h;
  insert into household_members (household_id, user_id, papel) values (h, auth.uid(), 'admin');
  perform privado.semear_categorias(h);
  return h;
end $$;
select privado.semear_categorias(id) from public.households;

-- contas
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  nome text not null check (char_length(nome) between 1 and 40),
  instituicao text check (char_length(instituicao) <= 40),
  tipo text not null check (tipo in ('corrente','carteira','dinheiro','poupanca','investimento','reserva','outra')),
  saldo_inicial numeric(14,2) not null default 0,
  aberta_em date not null default current_date,
  ativa boolean not null default true,
  criado_em timestamptz not null default now()
);
create index accounts_household on public.accounts (household_id);

-- lançamentos
-- valor com sinal: + entra na conta, − sai da conta.
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  conta_id uuid not null references public.accounts(id),
  tipo text not null check (tipo in ('entrada','saida','transferencia','ajuste')),
  valor numeric(14,2) not null check (valor <> 0),
  dia date not null,
  categoria_id uuid references public.categories(id),
  descricao text not null check (char_length(descricao) between 1 and 120),
  observacao text check (char_length(observacao) <= 500),
  transferencia_id uuid,
  estornado_em timestamptz,
  estornado_por uuid references public.profiles(id),
  criado_em timestamptz not null default now(),
  check ((tipo = 'entrada' and valor > 0) or (tipo = 'saida' and valor < 0) or tipo in ('transferencia','ajuste')),
  check ((tipo = 'transferencia') = (transferencia_id is not null)),
  check (tipo in ('entrada','saida') or categoria_id is null)
);
create index transactions_household_dia on public.transactions (household_id, dia desc);
create index transactions_conta on public.transactions (conta_id) where estornado_em is null;
create index transactions_transf on public.transactions (transferencia_id) where transferencia_id is not null;

-- saldo = saldo inicial + lançamentos não estornados (calculado no banco, em NUMERIC)
create view public.saldos with (security_invoker = true) as
  select a.id as conta_id, a.household_id, a.user_id, a.nome, a.tipo, a.ativa,
         a.saldo_inicial + coalesce(sum(t.valor) filter (where t.estornado_em is null), 0) as saldo
  from public.accounts a left join public.transactions t on t.conta_id = a.id
  group by a.id;

-- contas a pagar e recorrências
create table public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  descricao text not null check (char_length(descricao) between 1 and 120),
  valor numeric(14,2) not null check (valor > 0),
  categoria_id uuid references public.categories(id),
  dia_vencimento smallint not null check (dia_vencimento between 1 and 31),
  frequencia text not null default 'mensal' check (frequencia in ('mensal','anual')),
  inicio date not null,
  fim date,
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  check (fim is null or fim >= inicio)
);

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  descricao text not null check (char_length(descricao) between 1 and 120),
  valor numeric(14,2) not null check (valor > 0),
  vencimento date not null,
  categoria_id uuid references public.categories(id),
  status text not null default 'pendente' check (status in ('pendente','paga','cancelada')),
  recorrencia_id uuid references public.recurring_expenses(id),
  transacao_id uuid references public.transactions(id),
  pago_em date,
  criado_em timestamptz not null default now(),
  unique (recorrencia_id, vencimento),
  check ((status = 'paga') = (transacao_id is not null))
);
create index bills_household_venc on public.bills (household_id, vencimento);

-- funções internas
create or replace function privado.exigir_conta_minha(p_conta uuid) returns public.accounts
language plpgsql stable security definer set search_path = public as $$
declare a accounts;
begin
  select * into a from accounts where id = p_conta and household_id = privado.meu_household();
  if a.id is null then raise exception 'conta não encontrada'; end if;
  if a.user_id <> auth.uid() then raise exception 'só o responsável lança nesta conta'; end if;
  if not a.ativa then raise exception 'conta inativa'; end if;
  return a;
end $$;

create or replace function privado.exigir_categoria(p_cat uuid, p_tipo text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_cat is null then return; end if;
  if not exists (select 1 from categories where id = p_cat and household_id = privado.meu_household() and tipo = p_tipo) then
    raise exception 'categoria inválida para %', p_tipo;
  end if;
end $$;

-- RPCs
create or replace function public.lancar(p_conta uuid, p_tipo text, p_valor numeric, p_dia date,
  p_descricao text, p_categoria uuid default null, p_observacao text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare a accounts; v numeric(14,2); id_ uuid;
begin
  a := privado.exigir_conta_minha(p_conta);
  if p_valor is null or p_valor = 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  if p_tipo in ('entrada','saida') and p_valor < 0 then raise exception 'informe o valor sem sinal'; end if;
  v := case p_tipo when 'entrada' then p_valor when 'saida' then -p_valor when 'ajuste' then p_valor
       else null end;
  if v is null then raise exception 'tipo inválido'; end if;
  if p_tipo <> 'ajuste' then
    perform privado.exigir_categoria(p_categoria, case p_tipo when 'entrada' then 'receita' else 'despesa' end);
  end if;
  insert into transactions (household_id, user_id, conta_id, tipo, valor, dia, categoria_id, descricao, observacao)
  values (a.household_id, auth.uid(), a.id, p_tipo, v, p_dia, case when p_tipo <> 'ajuste' then p_categoria end,
          trim(p_descricao), nullif(trim(p_observacao), ''))
  returning id into id_;
  return id_;
end $$;

create or replace function public.transferir(p_origem uuid, p_destino uuid, p_valor numeric, p_dia date,
  p_descricao text default 'Transferência') returns uuid
language plpgsql security definer set search_path = public as $$
declare o accounts; t uuid := gen_random_uuid();
begin
  o := privado.exigir_conta_minha(p_origem);
  if p_origem = p_destino then raise exception 'origem e destino iguais'; end if;
  if not exists (select 1 from accounts where id = p_destino and household_id = o.household_id and ativa) then
    raise exception 'conta de destino inválida';
  end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  insert into transactions (household_id, user_id, conta_id, tipo, valor, dia, descricao, transferencia_id) values
    (o.household_id, auth.uid(), p_origem, 'transferencia', -p_valor, p_dia, trim(p_descricao), t),
    (o.household_id, auth.uid(), p_destino, 'transferencia', p_valor, p_dia, trim(p_descricao), t);
  return t;
end $$;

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
  update transactions set estornado_em = now(), estornado_por = auth.uid()
  where id = tr.id or (tr.transferencia_id is not null and transferencia_id = tr.transferencia_id);
end $$;

create or replace function public.criar_recorrencia(p_descricao text, p_valor numeric, p_dia_venc int,
  p_inicio date, p_frequencia text default 'mensal', p_categoria uuid default null, p_fim date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare id_ uuid;
begin
  if privado.meu_household() is null then raise exception 'sem grupo'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  insert into recurring_expenses (household_id, user_id, descricao, valor, categoria_id, dia_vencimento, frequencia, inicio, fim)
  values (privado.meu_household(), auth.uid(), trim(p_descricao), p_valor, p_categoria, p_dia_venc, p_frequencia, p_inicio, p_fim)
  returning id into id_;
  return id_;
end $$;

create or replace function public.encerrar_recorrencia(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update recurring_expenses set ativa = false
  where id = p_id and household_id = privado.meu_household() and user_id = auth.uid();
  if not found then raise exception 'recorrência não encontrada'; end if;
  update bills set status = 'cancelada' where recorrencia_id = p_id and status = 'pendente' and vencimento > current_date;
end $$;

-- gera as ocorrências até p_ate (idempotente). Dia 31 em mês curto vira o último dia do mês.
create or replace function public.gerar_contas(p_ate date) returns integer
language plpgsql security definer set search_path = public as $$
declare r recurring_expenses; m date; venc date; n integer := 0; passo interval;
begin
  if p_ate > current_date + interval '400 days' then raise exception 'período longo demais'; end if;
  for r in select * from recurring_expenses where household_id = privado.meu_household() and ativa loop
    passo := case r.frequencia when 'anual' then interval '1 year' else interval '1 month' end;
    m := date_trunc('month', r.inicio)::date;
    while m <= p_ate loop
      venc := least(m + (r.dia_vencimento - 1), (date_trunc('month', m) + interval '1 month - 1 day')::date);
      if venc >= r.inicio and venc <= p_ate and (r.fim is null or venc <= r.fim) then
        insert into bills (household_id, user_id, descricao, valor, vencimento, categoria_id, recorrencia_id)
        values (r.household_id, r.user_id, r.descricao, r.valor, venc, r.categoria_id, r.id)
        on conflict (recorrencia_id, vencimento) do nothing;
        if found then n := n + 1; end if;
      end if;
      m := (m + passo)::date;
    end loop;
  end loop;
  return n;
end $$;

create or replace function public.criar_conta_pagar(p_descricao text, p_valor numeric, p_vencimento date,
  p_categoria uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare id_ uuid;
begin
  if privado.meu_household() is null then raise exception 'sem grupo'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  insert into bills (household_id, user_id, descricao, valor, vencimento, categoria_id)
  values (privado.meu_household(), auth.uid(), trim(p_descricao), p_valor, p_vencimento, p_categoria)
  returning id into id_;
  return id_;
end $$;

-- pagar = criar a saída na conta + marcar paga, numa transação só (não duplica despesa)
create or replace function public.pagar_conta(p_bill uuid, p_conta uuid, p_dia date default current_date) returns uuid
language plpgsql security definer set search_path = public as $$
declare b bills; t uuid;
begin
  select * into b from bills where id = p_bill and household_id = privado.meu_household() for update;
  if b.id is null then raise exception 'conta não encontrada'; end if;
  if b.status <> 'pendente' then raise exception 'conta já está %', b.status; end if;
  t := public.lancar(p_conta, 'saida', b.valor, p_dia, b.descricao, b.categoria_id);
  update bills set status = 'paga', transacao_id = t, pago_em = p_dia where id = b.id;
  return t;
end $$;

create or replace function public.desfazer_pagamento(p_bill uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b bills;
begin
  select * into b from bills where id = p_bill and household_id = privado.meu_household() for update;
  if b.id is null or b.status <> 'paga' then raise exception 'conta não está paga'; end if;
  if (select user_id from transactions where id = b.transacao_id) <> auth.uid() then raise exception 'só quem pagou pode desfazer'; end if;
  update bills set status = 'pendente', transacao_id = null, pago_em = null where id = b.id;
  update transactions set estornado_em = now(), estornado_por = auth.uid() where id = b.transacao_id;
end $$;

create or replace function public.cancelar_conta(p_bill uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update bills set status = 'cancelada'
  where id = p_bill and household_id = privado.meu_household() and status = 'pendente';
  if not found then raise exception 'só contas pendentes podem ser canceladas'; end if;
end $$;

-- auditoria
create trigger auditar after insert or update or delete on public.categories for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.accounts for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.transactions for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.recurring_expenses for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.bills for each row execute function privado.auditar();

-- RLS
alter table public.categories enable row level security;
alter table public.accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.recurring_expenses enable row level security;
alter table public.bills enable row level security;

create policy ver on public.categories for select to authenticated using (household_id = privado.meu_household());
create policy inserir on public.categories for insert to authenticated with check (household_id = privado.meu_household());
create policy editar on public.categories for update to authenticated
  using (household_id = privado.meu_household()) with check (household_id = privado.meu_household());

create policy ver on public.accounts for select to authenticated using (household_id = privado.meu_household());
create policy inserir on public.accounts for insert to authenticated
  with check (user_id = auth.uid() and household_id = privado.meu_household());
create policy editar on public.accounts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and household_id = privado.meu_household());

create policy ver on public.transactions for select to authenticated using (household_id = privado.meu_household());
create policy ver on public.recurring_expenses for select to authenticated using (household_id = privado.meu_household());
create policy ver on public.bills for select to authenticated using (household_id = privado.meu_household());

-- privilégios
revoke all on public.categories, public.accounts, public.transactions, public.recurring_expenses, public.bills, public.saldos from anon;
revoke truncate, references, trigger on public.categories, public.accounts, public.transactions, public.recurring_expenses, public.bills from authenticated;
revoke delete on public.categories, public.accounts from authenticated;
revoke insert, update, delete on public.transactions, public.recurring_expenses, public.bills from authenticated;
revoke update on public.categories, public.accounts from authenticated;
grant update (nome, ativa) on public.categories to authenticated;
grant update (nome, instituicao, tipo, ativa) on public.accounts to authenticated;  -- saldo inicial só via ajuste
revoke insert, update, delete, truncate, references, trigger on public.saldos from authenticated;
grant select on public.saldos to authenticated;

revoke execute on all functions in schema privado from public, anon, authenticated;
grant execute on function privado.meu_household(), privado.mesmo_household(uuid) to authenticated;
revoke execute on function public.lancar, public.transferir, public.estornar, public.criar_recorrencia,
  public.encerrar_recorrencia, public.gerar_contas, public.criar_conta_pagar, public.pagar_conta,
  public.desfazer_pagamento, public.cancelar_conta, public.criar_household from public, anon;
grant execute on function public.lancar, public.transferir, public.estornar, public.criar_recorrencia,
  public.encerrar_recorrencia, public.gerar_contas, public.criar_conta_pagar, public.pagar_conta,
  public.desfazer_pagamento, public.cancelar_conta, public.criar_household to authenticated;
