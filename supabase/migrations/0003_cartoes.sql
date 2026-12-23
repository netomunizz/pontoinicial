-- 0003 Cartões de crédito (apenas APELIDO para organização).
-- NUNCA guardar número, validade ou código: não existe campo para isso
-- e o nome recusa sequências longas de dígitos.
-- Regra anti-dupla-despesa: a COMPRA (parcelas) é a despesa; o PAGAMENTO
-- da fatura só tira dinheiro da conta (tipo 'fatura', fora do resumo).

create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  nome text not null check (char_length(nome) between 1 and 40 and length(regexp_replace(nome, '[^0-9]', '', 'g')) < 8),
  instituicao text check (char_length(instituicao) <= 40 and length(regexp_replace(instituicao, '[^0-9]', '', 'g')) < 8),
  limite numeric(14,2) not null default 0 check (limite >= 0),
  dia_fechamento smallint not null check (dia_fechamento between 1 and 31),
  dia_vencimento smallint not null check (dia_vencimento between 1 and 31),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.card_purchases (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  cartao_id uuid not null references public.credit_cards(id),
  descricao text not null check (char_length(descricao) between 1 and 120),
  valor_total numeric(14,2) not null check (valor_total > 0),
  parcelas smallint not null check (parcelas between 1 and 48),
  dia_compra date not null,
  categoria_id uuid references public.categories(id),
  estornado_em timestamptz,
  criado_em timestamptz not null default now()
);

-- competencia = 1º dia do mês em que a fatura VENCE
create table public.installments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  compra_id uuid not null references public.card_purchases(id) on delete cascade,
  cartao_id uuid not null references public.credit_cards(id),
  numero smallint not null,
  valor numeric(14,2) not null check (valor > 0),
  competencia date not null check (extract(day from competencia) = 1),
  unique (compra_id, numero)
);
create index installments_cartao_comp on public.installments (cartao_id, competencia);

-- novo tipo de lançamento: pagamento de fatura (sai da conta, não é despesa)
alter table public.transactions drop constraint transactions_tipo_check;
alter table public.transactions add constraint transactions_tipo_check
  check (tipo in ('entrada','saida','transferencia','ajuste','fatura'));
alter table public.transactions drop constraint transactions_check;
alter table public.transactions add constraint transactions_check
  check ((tipo = 'entrada' and valor > 0) or (tipo in ('saida','fatura') and valor < 0) or tipo in ('transferencia','ajuste'));

create table public.card_payments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  cartao_id uuid not null references public.credit_cards(id),
  competencia date not null check (extract(day from competencia) = 1),
  transacao_id uuid not null unique references public.transactions(id),
  valor numeric(14,2) not null check (valor > 0),
  criado_em timestamptz not null default now()
);

-- faturas: total das parcelas x pagamentos não estornados
create view public.faturas with (security_invoker = true) as
  with p as (
    select i.cartao_id, i.competencia, sum(i.valor) as total
    from public.installments i join public.card_purchases c on c.id = i.compra_id
    where c.estornado_em is null group by 1, 2),
  g as (
    select cp.cartao_id, cp.competencia, sum(cp.valor) as pago
    from public.card_payments cp join public.transactions t on t.id = cp.transacao_id
    where t.estornado_em is null group by 1, 2)
  select coalesce(p.cartao_id, g.cartao_id) as cartao_id, coalesce(p.competencia, g.competencia) as competencia,
         coalesce(p.total, 0)::numeric(14,2) as total, coalesce(g.pago, 0)::numeric(14,2) as pago,
         (coalesce(p.total, 0) - coalesce(g.pago, 0))::numeric(14,2) as restante
  from p full join g on g.cartao_id = p.cartao_id and g.competencia = p.competencia;

create view public.limites with (security_invoker = true) as
  select c.id as cartao_id, c.household_id, c.user_id, c.nome, c.limite, c.ativo, c.dia_fechamento, c.dia_vencimento,
         coalesce((select sum(restante) from public.faturas f where f.cartao_id = c.id), 0)::numeric(14,2) as utilizado,
         (c.limite - coalesce((select sum(restante) from public.faturas f where f.cartao_id = c.id), 0))::numeric(14,2) as disponivel
  from public.credit_cards c;

-- mês de vencimento da fatura em que a compra cai
create or replace function privado.competencia_compra(p_dia date, p_fech int, p_venc int) returns date
language sql immutable as $$
  select (date_trunc('month', p_dia)
          + case when extract(day from p_dia) > least(p_fech, extract(day from (date_trunc('month', p_dia) + interval '1 month - 1 day'))) then interval '1 month' else interval '0' end
          + case when p_venc <= p_fech then interval '1 month' else interval '0' end)::date
$$;

create or replace function public.comprar_cartao(p_cartao uuid, p_descricao text, p_valor numeric, p_parcelas int,
  p_dia date, p_categoria uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare c credit_cards; compra uuid; base numeric(14,2); resto numeric(14,2); comp date; i int;
begin
  select * into c from credit_cards where id = p_cartao and household_id = privado.meu_household();
  if c.id is null then raise exception 'cartão não encontrado'; end if;
  if c.user_id <> auth.uid() then raise exception 'só o responsável lança neste cartão'; end if;
  if not c.ativo then raise exception 'cartão inativo'; end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  if p_parcelas is null or p_parcelas not between 1 and 48 then raise exception 'parcelas entre 1 e 48'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  insert into card_purchases (household_id, user_id, cartao_id, descricao, valor_total, parcelas, dia_compra, categoria_id)
  values (c.household_id, auth.uid(), c.id, trim(p_descricao), p_valor, p_parcelas, p_dia, p_categoria) returning id into compra;
  -- divide em centavos; a diferença do arredondamento vai na 1ª parcela (soma sempre bate)
  base := trunc(p_valor / p_parcelas, 2);
  resto := p_valor - base * p_parcelas;
  comp := privado.competencia_compra(p_dia, c.dia_fechamento, c.dia_vencimento);
  for i in 1..p_parcelas loop
    insert into installments (household_id, compra_id, cartao_id, numero, valor, competencia)
    values (c.household_id, compra, c.id, i, base + case when i = 1 then resto else 0 end, (comp + (i - 1) * interval '1 month')::date);
  end loop;
  return compra;
end $$;

create or replace function public.estornar_compra(p_compra uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update card_purchases set estornado_em = now()
  where id = p_compra and household_id = privado.meu_household() and user_id = auth.uid() and estornado_em is null;
  if not found then raise exception 'compra não encontrada ou já estornada'; end if;
end $$;

create or replace function public.pagar_fatura(p_cartao uuid, p_competencia date, p_conta uuid,
  p_valor numeric default null, p_dia date default current_date) returns uuid
language plpgsql security definer set search_path = public as $$
declare c credit_cards; a accounts; rest numeric(14,2); v numeric(14,2); t uuid;
begin
  select * into c from credit_cards where id = p_cartao and household_id = privado.meu_household();
  if c.id is null then raise exception 'cartão não encontrado'; end if;
  a := privado.exigir_conta_minha(p_conta);
  select restante into rest from faturas where cartao_id = c.id and competencia = date_trunc('month', p_competencia)::date;
  v := coalesce(p_valor, rest);
  if v is null or v <= 0 or v <> round(v, 2) then raise exception 'nada a pagar nesta fatura'; end if;
  if v > coalesce(rest, 0) then raise exception 'valor maior que o restante da fatura'; end if;
  insert into transactions (household_id, user_id, conta_id, tipo, valor, dia, descricao)
  values (a.household_id, auth.uid(), a.id, 'fatura', -v, p_dia, 'Fatura ' || c.nome || ' ' || to_char(p_competencia, 'MM/YYYY'))
  returning id into t;
  insert into card_payments (household_id, cartao_id, competencia, transacao_id, valor)
  values (a.household_id, c.id, date_trunc('month', p_competencia)::date, t, v);
  return t;
end $$;

-- auditoria
create trigger auditar after insert or update or delete on public.credit_cards for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.card_purchases for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.card_payments for each row execute function privado.auditar();

-- RLS
alter table public.credit_cards enable row level security;
alter table public.card_purchases enable row level security;
alter table public.installments enable row level security;
alter table public.card_payments enable row level security;
create policy ver on public.credit_cards for select to authenticated using (household_id = privado.meu_household());
create policy inserir on public.credit_cards for insert to authenticated with check (user_id = auth.uid() and household_id = privado.meu_household());
create policy editar on public.credit_cards for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and household_id = privado.meu_household());
create policy ver on public.card_purchases for select to authenticated using (household_id = privado.meu_household());
create policy ver on public.installments for select to authenticated using (household_id = privado.meu_household());
create policy ver on public.card_payments for select to authenticated using (household_id = privado.meu_household());

-- privilégios
revoke all on public.credit_cards, public.card_purchases, public.installments, public.card_payments, public.faturas, public.limites from anon;
revoke truncate, references, trigger, delete on public.credit_cards from authenticated;
revoke update on public.credit_cards from authenticated;
grant update (nome, instituicao, limite, dia_fechamento, dia_vencimento, ativo) on public.credit_cards to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.card_purchases, public.installments, public.card_payments, public.faturas, public.limites from authenticated;
grant select on public.faturas, public.limites to authenticated;
revoke execute on function privado.competencia_compra(date, int, int) from public, anon, authenticated;
revoke execute on function public.comprar_cartao, public.estornar_compra, public.pagar_fatura from public, anon;
grant execute on function public.comprar_cartao, public.estornar_compra, public.pagar_fatura to authenticated;
