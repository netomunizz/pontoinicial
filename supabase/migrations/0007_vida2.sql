-- 0007 Vida 2: meu x casal, favoritos, marcar pago sem conta, cartões sem dias,
-- dívidas, agenda, estudos, treino e dados de saúde do perfil.

-- meu x casal em contas e cartões
alter table public.accounts add column compartilhada boolean not null default false;
alter table public.credit_cards add column compartilhada boolean not null default false;
alter table public.credit_cards add column bandeira text check (bandeira in ('mastercard','visa','elo','amex','hipercard','outra'));
alter table public.credit_cards alter column dia_fechamento drop not null;
alter table public.credit_cards alter column dia_vencimento drop not null;

drop policy editar on public.accounts;
create policy editar on public.accounts for update to authenticated
  using (household_id = privado.meu_household() and (user_id = auth.uid() or compartilhada))
  with check (household_id = privado.meu_household());
drop policy editar on public.credit_cards;
create policy editar on public.credit_cards for update to authenticated
  using (household_id = privado.meu_household() and (user_id = auth.uid() or compartilhada))
  with check (household_id = privado.meu_household());
grant update (nome, instituicao, tipo, ativa, compartilhada) on public.accounts to authenticated;
grant update (nome, instituicao, limite, dia_fechamento, dia_vencimento, ativo, compartilhada, bandeira) on public.credit_cards to authenticated;

create or replace function privado.exigir_conta_minha(p_conta uuid) returns public.accounts
language plpgsql stable security definer set search_path = public as $$
declare a accounts;
begin
  select * into a from accounts where id = p_conta and household_id = privado.meu_household();
  if a.id is null then raise exception 'conta não encontrada'; end if;
  if a.user_id <> auth.uid() and not a.compartilhada then raise exception 'essa conta é do seu par: só ele(a) lança nela'; end if;
  if not a.ativa then raise exception 'conta inativa'; end if;
  return a;
end $$;

create or replace function public.comprar_cartao(p_cartao uuid, p_descricao text, p_valor numeric, p_parcelas int,
  p_dia date, p_categoria uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare c credit_cards; compra uuid; base numeric(14,2); resto numeric(14,2); comp date; i int;
begin
  select * into c from credit_cards where id = p_cartao and household_id = privado.meu_household();
  if c.id is null then raise exception 'cartão não encontrado'; end if;
  if c.user_id <> auth.uid() and not c.compartilhada then raise exception 'esse cartão é do seu par'; end if;
  if not c.ativo then raise exception 'cartão inativo'; end if;
  if c.dia_fechamento is null or c.dia_vencimento is null then raise exception 'informe o dia de fechamento e de vencimento do cartão'; end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  if p_parcelas is null or p_parcelas not between 1 and 48 then raise exception 'parcelas entre 1 e 48'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  insert into card_purchases (household_id, user_id, cartao_id, descricao, valor_total, parcelas, dia_compra, categoria_id)
  values (c.household_id, auth.uid(), c.id, coalesce(nullif(trim(p_descricao), ''), 'Compra'), p_valor, p_parcelas, p_dia, p_categoria) returning id into compra;
  base := trunc(p_valor / p_parcelas, 2);
  resto := p_valor - base * p_parcelas;
  comp := privado.competencia_compra(p_dia, c.dia_fechamento, c.dia_vencimento);
  for i in 1..p_parcelas loop
    insert into installments (household_id, compra_id, cartao_id, numero, valor, competencia)
    values (c.household_id, compra, c.id, i, base + case when i = 1 then resto else 0 end, (comp + (i - 1) * interval '1 month')::date);
  end loop;
  return compra;
end $$;

drop view public.limites;
create view public.limites with (security_invoker = true) as
  select c.id as cartao_id, c.household_id, c.user_id, c.nome, c.limite, c.ativo, c.dia_fechamento, c.dia_vencimento,
         c.compartilhada, c.bandeira,
         coalesce((select sum(restante) from public.faturas f where f.cartao_id = c.id), 0)::numeric(14,2) as utilizado,
         (c.limite - coalesce((select sum(restante) from public.faturas f where f.cartao_id = c.id), 0))::numeric(14,2) as disponivel
  from public.credit_cards c;
grant select on public.limites to authenticated;

-- contas a pagar: do casal e "marcar pago" sem conta
alter table public.bills add column compartilhada boolean not null default false;
alter table public.bills add column pago_sem_conta boolean not null default false;
alter table public.recurring_expenses add column compartilhada boolean not null default false;
alter table public.bills drop constraint bills_check;
alter table public.bills add constraint bills_pagamento_check check (
  (status = 'paga' and (transacao_id is not null or pago_sem_conta)) or
  (status <> 'paga' and transacao_id is null and not pago_sem_conta));

drop function public.criar_conta_pagar(text, numeric, date, uuid);
create function public.criar_conta_pagar(p_descricao text, p_valor numeric, p_vencimento date,
  p_categoria uuid default null, p_casal boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare id_ uuid;
begin
  if privado.meu_household() is null then raise exception 'sem grupo'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  insert into bills (household_id, user_id, descricao, valor, vencimento, categoria_id, compartilhada)
  values (privado.meu_household(), auth.uid(), trim(p_descricao), p_valor, p_vencimento, p_categoria, coalesce(p_casal, false))
  returning id into id_;
  return id_;
end $$;

drop function public.criar_recorrencia(text, numeric, int, date, text, uuid, date);
create function public.criar_recorrencia(p_descricao text, p_valor numeric, p_dia_venc int,
  p_inicio date, p_frequencia text default 'mensal', p_categoria uuid default null, p_fim date default null,
  p_casal boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare id_ uuid;
begin
  if privado.meu_household() is null then raise exception 'sem grupo'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  insert into recurring_expenses (household_id, user_id, descricao, valor, categoria_id, dia_vencimento, frequencia, inicio, fim, compartilhada)
  values (privado.meu_household(), auth.uid(), trim(p_descricao), p_valor, p_categoria, p_dia_venc, p_frequencia, p_inicio, p_fim, coalesce(p_casal, false))
  returning id into id_;
  return id_;
end $$;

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
        insert into bills (household_id, user_id, descricao, valor, vencimento, categoria_id, recorrencia_id, compartilhada)
        values (r.household_id, r.user_id, r.descricao, r.valor, venc, r.categoria_id, r.id, r.compartilhada)
        on conflict (recorrencia_id, vencimento) do nothing;
        if found then n := n + 1; end if;
      end if;
      m := (m + passo)::date;
    end loop;
  end loop;
  return n;
end $$;

drop function public.pagar_conta(uuid, uuid, date);
create function public.pagar_conta(p_bill uuid, p_conta uuid default null, p_dia date default current_date) returns uuid
language plpgsql security definer set search_path = public as $$
declare b bills; t uuid;
begin
  select * into b from bills where id = p_bill and household_id = privado.meu_household() for update;
  if b.id is null then raise exception 'conta não encontrada'; end if;
  if b.status <> 'pendente' then raise exception 'conta já está %', b.status; end if;
  if p_conta is null then
    update bills set status = 'paga', pago_sem_conta = true, pago_em = p_dia where id = b.id;
    return null;
  end if;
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
  if b.transacao_id is not null then
    if (select user_id from transactions where id = b.transacao_id) <> auth.uid() then raise exception 'só quem pagou pode desfazer'; end if;
    update bills set status = 'pendente', transacao_id = null, pago_em = null where id = b.id;
    update transactions set estornado_em = now(), estornado_por = auth.uid() where id = b.transacao_id;
  else
    update bills set status = 'pendente', pago_sem_conta = false, pago_em = null where id = b.id;
  end if;
end $$;

-- categorias novas e favoritos
create or replace function privado.semear_categorias(h uuid) returns void
language sql security definer set search_path = public as $$
  insert into categories (household_id, tipo, nome)
  select h, t, n from (values
    ('receita','Salário'),('receita','Renda extra'),('receita','Serviços'),('receita','Investimentos'),('receita','Empréstimo'),('receita','Outros'),
    ('despesa','Alimentação'),('despesa','Moradia'),('despesa','Internet'),('despesa','Água'),('despesa','Luz'),('despesa','Seguros'),
    ('despesa','Transporte'),('despesa','Saúde'),('despesa','Educação'),('despesa','Lazer'),('despesa','Compras'),('despesa','Assinaturas'),
    ('despesa','Veículos'),('despesa','Dívidas'),('despesa','Outros')
  ) v(t, n)
  on conflict do nothing
$$;
select privado.semear_categorias(id) from public.households;

create table public.favoritos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid default auth.uid() references public.profiles(id),
  nome text not null check (char_length(nome) between 1 and 60),
  tipo text not null check (tipo in ('entrada','saida')),
  categoria_id uuid references public.categories(id),
  valor_sugerido numeric(14,2) check (valor_sugerido > 0),
  ordem smallint not null default 0,
  criado_em timestamptz not null default now()
);

create or replace function privado.semear_favoritos(h uuid) returns void
language sql security definer set search_path = public as $$
  insert into favoritos (household_id, user_id, nome, tipo, categoria_id, ordem)
  select h, null, f.nome, f.tipo, (select id from categories c where c.household_id = h and c.nome = f.cat and c.tipo = case f.tipo when 'entrada' then 'receita' else 'despesa' end), f.ordem
  from (values
    ('Salário','entrada','Salário',1), ('Dinheiro – outros','entrada','Outros',2),
    ('Internet – FBNet','saida','Internet',3), ('Água – Embasa','saida','Água',4), ('Luz – Coelba','saida','Luz',5),
    ('Seguro veicular – Protege','saida','Seguros',6)
  ) f(nome, tipo, cat, ordem)
  where not exists (select 1 from favoritos x where x.household_id = h and x.nome = f.nome)
$$;
select privado.semear_favoritos(id) from public.households;

-- cartões do casal (dias definidos depois, na primeira compra)
insert into public.credit_cards (household_id, user_id, nome, instituicao, bandeira, compartilhada)
select h.id, (select user_id from public.household_members m where m.household_id = h.id order by (papel = 'admin') desc, entrou_em limit 1),
       c.nome, c.inst, c.band, true
from public.households h cross join (values ('Nubank', 'Nubank', 'mastercard'), ('Digio', 'Digio', null)) c(nome, inst, band)
where exists (select 1 from public.household_members m where m.household_id = h.id)
  and not exists (select 1 from public.credit_cards x where x.household_id = h.id and x.nome = c.nome);

create or replace function public.criar_household(p_nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  if exists (select 1 from household_members where user_id = auth.uid()) then raise exception 'você já faz parte de um grupo'; end if;
  insert into households (nome) values (trim(p_nome)) returning id into h;
  insert into household_members (household_id, user_id, papel) values (h, auth.uid(), 'admin');
  perform privado.semear_categorias(h);
  perform privado.semear_favoritos(h);
  return h;
end $$;

-- dívidas e empréstimos (parcelas viram contas a pagar)
create table public.debts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  compartilhada boolean not null default false,
  tipo text not null check (tipo in ('emprestimo','divida','financiamento')),
  descricao text not null check (char_length(descricao) between 1 and 120),
  credor text check (char_length(credor) <= 60),
  valor_parcela numeric(14,2) not null check (valor_parcela > 0),
  parcelas smallint not null check (parcelas between 1 and 480),
  primeiro_vencimento date not null,
  recorrencia_id uuid not null references public.recurring_expenses(id),
  criado_em timestamptz not null default now()
);

create or replace function public.criar_divida(p_tipo text, p_descricao text, p_credor text, p_valor_parcela numeric,
  p_parcelas int, p_primeiro_venc date, p_casal boolean default false,
  p_valor_recebido numeric default null, p_conta uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid := privado.meu_household(); r uuid; d uuid; cat uuid;
begin
  if h is null then raise exception 'sem grupo'; end if;
  if p_parcelas is null or p_parcelas not between 1 and 480 then raise exception 'parcelas entre 1 e 480'; end if;
  select id into cat from categories where household_id = h and tipo = 'despesa' and nome = 'Dívidas';
  r := public.criar_recorrencia(p_descricao || coalesce(' – ' || nullif(trim(p_credor), ''), ''), p_valor_parcela,
         extract(day from p_primeiro_venc)::int, p_primeiro_venc, 'mensal', cat,
         (p_primeiro_venc + (p_parcelas - 1) * interval '1 month')::date, p_casal);
  insert into debts (household_id, user_id, compartilhada, tipo, descricao, credor, valor_parcela, parcelas, primeiro_vencimento, recorrencia_id)
  values (h, auth.uid(), coalesce(p_casal, false), p_tipo, trim(p_descricao), nullif(trim(p_credor), ''), p_valor_parcela, p_parcelas, p_primeiro_venc, r)
  returning id into d;
  -- empréstimo recebido entra na conta (não é renda do trabalho: categoria Empréstimo)
  if p_valor_recebido is not null and p_conta is not null then
    perform public.lancar(p_conta, 'entrada', p_valor_recebido, current_date, 'Empréstimo recebido – ' || trim(p_descricao),
      (select id from categories where household_id = h and tipo = 'receita' and nome = 'Empréstimo'));
  end if;
  return d;
end $$;

create view public.dividas with (security_invoker = true) as
  select d.*, (d.valor_parcela * d.parcelas)::numeric(14,2) as total,
         (select count(*) from public.bills b where b.recorrencia_id = d.recorrencia_id and b.status = 'paga')::int as pagas,
         ((d.parcelas - (select count(*) from public.bills b where b.recorrencia_id = d.recorrencia_id and b.status = 'paga')) * d.valor_parcela)::numeric(14,2) as restante
  from public.debts d;

-- agenda: lembretes e datas especiais
create table public.agenda (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  compartilhado boolean not null default false,
  tipo text not null check (tipo in ('lembrete','data')),
  titulo text not null check (char_length(titulo) between 1 and 120),
  dia date not null,
  repete_anual boolean not null default false,
  feito_em timestamptz,
  criado_em timestamptz not null default now()
);
create index agenda_household_dia on public.agenda (household_id, dia);

-- estudos
create table public.study_subjects (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  nome text not null check (char_length(nome) between 1 and 60),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create table public.study_topics (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  materia_id uuid not null references public.study_subjects(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 120),
  estudado_em date,
  ordem smallint not null default 0,
  criado_em timestamptz not null default now()
);
create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  materia_id uuid not null references public.study_subjects(id) on delete cascade,
  assunto_id uuid references public.study_topics(id) on delete set null,
  dia date not null,
  minutos integer not null check (minutos between 1 and 1440),
  criado_em timestamptz not null default now()
);
create index study_sessions_user_dia on public.study_sessions (user_id, dia desc);

-- treino: ficha e execução
create table public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  nome text not null check (char_length(nome) between 1 and 40),
  dias smallint[] not null default '{}' check (dias <@ array[0,1,2,3,4,5,6]::smallint[]),
  ativo boolean not null default true,
  ordem smallint not null default 0,
  criado_em timestamptz not null default now()
);
create table public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  ficha_id uuid not null references public.workout_plans(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 60),
  series smallint check (series between 1 and 20),
  repeticoes text check (char_length(repeticoes) <= 20),
  carga text check (char_length(carga) <= 20),
  observacao text check (char_length(observacao) <= 200),
  ordem smallint not null default 0
);
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  ficha_id uuid not null references public.workout_plans(id) on delete cascade,
  dia date not null,
  feitos uuid[] not null default '{}',
  concluido boolean not null default false,
  atualizado_em timestamptz not null default now(),
  unique (user_id, ficha_id, dia)
);

-- saúde no perfil
alter table public.profiles add column altura_cm numeric(5,1) check (altura_cm between 80 and 250);
alter table public.profiles add column peso_inicial numeric(5,2) check (peso_inicial between 20 and 400);
alter table public.profiles add column peso_meta numeric(5,2) check (peso_meta between 20 and 400);
alter table public.profiles add column frequencia_peso_dias smallint not null default 7 check (frequencia_peso_dias in (1, 7, 14, 15, 30));
alter table public.profiles add column configurado boolean not null default false;
grant update (nome, meta_agua_ml, altura_cm, peso_inicial, peso_meta, frequencia_peso_dias, configurado) on public.profiles to authenticated;

create table public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  dia date not null,
  peso_kg numeric(5,2) not null check (peso_kg between 20 and 400),
  criado_em timestamptz not null default now(),
  unique (user_id, dia)
);

-- auditoria
create trigger auditar after insert or update or delete on public.favoritos for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.debts for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.agenda for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.study_sessions for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.workout_sessions for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.body_metrics for each row execute function privado.auditar();

-- RLS: todos veem o do casal; escreve o dono (ou ambos se for do casal)
alter table public.favoritos enable row level security;
alter table public.debts enable row level security;
alter table public.agenda enable row level security;
alter table public.study_subjects enable row level security;
alter table public.study_topics enable row level security;
alter table public.study_sessions enable row level security;
alter table public.workout_plans enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.body_metrics enable row level security;

create policy ver on public.favoritos for select to authenticated using (household_id = privado.meu_household());
create policy escrever on public.favoritos for all to authenticated
  using (household_id = privado.meu_household() and (user_id is null or user_id = auth.uid()))
  with check (household_id = privado.meu_household() and (user_id is null or user_id = auth.uid()));
create policy ver on public.debts for select to authenticated using (household_id = privado.meu_household());
create policy ver on public.agenda for select to authenticated using (household_id = privado.meu_household());
create policy inserir on public.agenda for insert to authenticated
  with check (household_id = privado.meu_household() and user_id = auth.uid());
create policy editar on public.agenda for update to authenticated
  using (household_id = privado.meu_household() and (user_id = auth.uid() or compartilhado))
  with check (household_id = privado.meu_household() and (user_id = auth.uid() or compartilhado));
create policy apagar on public.agenda for delete to authenticated
  using (household_id = privado.meu_household() and (user_id = auth.uid() or compartilhado));
do $$ declare t text; begin
  foreach t in array array['study_subjects','study_topics','study_sessions','workout_plans','workout_exercises','workout_sessions','body_metrics'] loop
    execute format('create policy ver on public.%I for select to authenticated using (household_id = privado.meu_household())', t);
    execute format('create policy escrever on public.%I for all to authenticated using (user_id = auth.uid() and household_id = privado.meu_household()) with check (user_id = auth.uid() and household_id = privado.meu_household())', t);
  end loop;
end $$;

-- permissões
grant select, insert, update, delete on public.favoritos, public.agenda, public.study_subjects, public.study_topics,
  public.study_sessions, public.workout_plans, public.workout_exercises, public.workout_sessions, public.body_metrics to authenticated;
grant select on public.debts, public.dividas to authenticated;
revoke execute on function privado.semear_favoritos(uuid) from public, anon, authenticated;
revoke execute on function public.criar_conta_pagar, public.criar_recorrencia, public.pagar_conta, public.criar_divida from public, anon;
grant execute on function public.criar_conta_pagar, public.criar_recorrencia, public.pagar_conta, public.criar_divida to authenticated;

-- saldos agora diz se a conta é do casal
create or replace view public.saldos with (security_invoker = true) as
  select a.id as conta_id, a.household_id, a.user_id, a.nome, a.tipo, a.ativa,
         a.saldo_inicial + coalesce(sum(t.valor) filter (where t.estornado_em is null), 0) as saldo,
         a.compartilhada
  from public.accounts a left join public.transactions t on t.conta_id = a.id
  group by a.id;

-- fatura: marcar como paga sem escolher conta (e desfazer)
alter table public.card_payments alter column transacao_id drop not null;
alter table public.card_payments add column user_id uuid references public.profiles(id);
alter table public.card_payments add column desfeito_em timestamptz;
alter table public.card_payments add constraint card_payments_marcacao check (transacao_id is not null or user_id is not null);

create or replace view public.faturas with (security_invoker = true) as
  with p as (
    select i.cartao_id, i.competencia, sum(i.valor) as total
    from public.installments i join public.card_purchases c on c.id = i.compra_id
    where c.estornado_em is null group by 1, 2),
  g as (
    select cp.cartao_id, cp.competencia, sum(cp.valor) as pago
    from public.card_payments cp left join public.transactions t on t.id = cp.transacao_id
    where cp.desfeito_em is null and (cp.transacao_id is null or t.estornado_em is null) group by 1, 2)
  select coalesce(p.cartao_id, g.cartao_id) as cartao_id, coalesce(p.competencia, g.competencia) as competencia,
         coalesce(p.total, 0)::numeric(14,2) as total, coalesce(g.pago, 0)::numeric(14,2) as pago,
         (coalesce(p.total, 0) - coalesce(g.pago, 0))::numeric(14,2) as restante
  from p full join g on g.cartao_id = p.cartao_id and g.competencia = p.competencia;

create or replace function public.pagar_fatura(p_cartao uuid, p_competencia date, p_conta uuid,
  p_valor numeric default null, p_dia date default current_date) returns uuid
language plpgsql security definer set search_path = public as $$
declare c credit_cards; a accounts; rest numeric(14,2); v numeric(14,2); t uuid;
begin
  select * into c from credit_cards where id = p_cartao and household_id = privado.meu_household();
  if c.id is null then raise exception 'cartão não encontrado'; end if;
  select restante into rest from faturas where cartao_id = c.id and competencia = date_trunc('month', p_competencia)::date;
  v := coalesce(p_valor, rest);
  if v is null or v <= 0 or v <> round(v, 2) then raise exception 'nada a pagar nesta fatura'; end if;
  if v > coalesce(rest, 0) then raise exception 'valor maior que o restante da fatura'; end if;
  if p_conta is null then
    -- só marca como paga (não mexe em saldo de conta nenhuma)
    insert into card_payments (household_id, cartao_id, competencia, transacao_id, valor, user_id)
    values (c.household_id, c.id, date_trunc('month', p_competencia)::date, null, v, auth.uid());
    return null;
  end if;
  a := privado.exigir_conta_minha(p_conta);
  insert into transactions (household_id, user_id, conta_id, tipo, valor, dia, descricao)
  values (a.household_id, auth.uid(), a.id, 'fatura', -v, p_dia, 'Fatura ' || c.nome || ' ' || to_char(p_competencia, 'MM/YYYY'))
  returning id into t;
  insert into card_payments (household_id, cartao_id, competencia, transacao_id, valor, user_id)
  values (a.household_id, c.id, date_trunc('month', p_competencia)::date, t, v, auth.uid());
  return t;
end $$;

create or replace function public.desfazer_fatura(p_cartao uuid, p_competencia date) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer; cp record;
begin
  n := 0;
  for cp in select * from card_payments where cartao_id = p_cartao and competencia = date_trunc('month', p_competencia)::date
      and household_id = privado.meu_household() and desfeito_em is null loop
    if cp.transacao_id is not null then
      update transactions set estornado_em = now(), estornado_por = auth.uid() where id = cp.transacao_id and estornado_em is null;
    end if;
    update card_payments set desfeito_em = now() where id = cp.id;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'essa fatura não tem pagamento para desfazer'; end if;
  return n;
end $$;
revoke execute on function public.desfazer_fatura(uuid, date) from public, anon;
grant execute on function public.desfazer_fatura(uuid, date) to authenticated;
