-- 0016 (Vida 9): tipos de cardio do casal; contas de PESSOAS (só recebem Pix: mãe, pai, presente, ajuda) e conta "Dinheiro em espécie".
-- Pix para uma pessoa = transferência da nossa conta para a conta da pessoa. O dinheiro sai do casal
-- (conta como gasto nos relatórios), mas a conta da pessoa nunca envia, nunca paga e não entra no saldo do casal.

alter table public.accounts drop constraint accounts_tipo_check;
alter table public.accounts add constraint accounts_tipo_check
  check (tipo in ('corrente','carteira','dinheiro','poupanca','investimento','reserva','outra','pessoa'));

-- conta de pessoa: só pode RECEBER transferência (valor positivo). Nada de gasto, entrada, fatura, ajuste ou envio.
create or replace function privado.pessoa_so_recebe() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from accounts where id = new.conta_id and tipo = 'pessoa')
     and not (new.tipo = 'transferencia' and new.valor > 0) then
    raise exception 'conta de pessoa só recebe Pix: não envia nem paga nada';
  end if;
  return new;
end $$;
create trigger pessoa_so_recebe before insert or update of conta_id, tipo, valor on public.transactions
  for each row execute function privado.pessoa_so_recebe();

-- uma conta com movimento não vira (nem deixa de ser) conta de pessoa
create or replace function privado.tipo_pessoa_fixo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (old.tipo = 'pessoa') <> (new.tipo = 'pessoa') and exists (select 1 from transactions where conta_id = old.id) then
    raise exception 'esta conta já tem lançamentos: não dá para trocar entre conta nossa e conta de pessoa';
  end if;
  return new;
end $$;
create trigger tipo_pessoa_fixo before update of tipo on public.accounts
  for each row execute function privado.tipo_pessoa_fixo();

-- saldo do casal: sem as contas de pessoas (o dinheiro já não é nosso)
create or replace view public.saldos with (security_invoker = true) as
  select a.id as conta_id, a.household_id, a.user_id, a.nome, a.tipo, a.ativa,
         a.saldo_inicial + coalesce(sum(t.valor) filter (where t.estornado_em is null), 0) as saldo,
         a.compartilhada
  from public.accounts a left join public.transactions t on t.conta_id = a.id
  where a.tipo <> 'pessoa'
  group by a.id;

-- pessoas e quanto já receberam de nós
create view public.pessoas with (security_invoker = true) as
  select a.id as conta_id, a.household_id, a.nome, a.ativa,
         coalesce(sum(t.valor) filter (where t.estornado_em is null), 0) as recebido
  from public.accounts a left join public.transactions t on t.conta_id = a.id
  where a.tipo = 'pessoa'
  group by a.id;
grant select on public.pessoas to authenticated;
revoke all on public.pessoas from anon;

-- tipos de cardio (catálogo do casal, os dois editam)
create table public.cardio_tipos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  nome text not null check (char_length(trim(nome)) between 1 and 40),
  criado_em timestamptz not null default now(),
  unique (household_id, nome)
);
create trigger auditar after insert or update or delete on public.cardio_tipos for each row execute function privado.auditar();
alter table public.cardio_tipos enable row level security;
create policy ver on public.cardio_tipos for select to authenticated using (household_id = privado.meu_household());
create policy escrever on public.cardio_tipos for all to authenticated
  using (household_id = privado.meu_household()) with check (household_id = privado.meu_household());
revoke all on public.cardio_tipos from anon;
grant select, insert, update, delete on public.cardio_tipos to authenticated;

-- os de sempre + os que o casal já usou no check-in
create or replace function privado.semear_cardios(h uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into cardio_tipos (household_id, nome)
  select h, n from unnest(array['Bicicleta','Corrida','Caminhada','Futevôlei','Esteira','Natação','Pular corda','Elíptico','Escada']) n
  union
  select h, trim(x->>'tipo') from daily_checkins c cross join lateral jsonb_array_elements(c.cardios) x
   where c.household_id = h and char_length(trim(x->>'tipo')) between 1 and 40
  union
  select h, trim(cardio_tipo) from daily_checkins where household_id = h and char_length(trim(cardio_tipo)) between 1 and 40
  on conflict (household_id, nome) do nothing;
end $$;
revoke all on function privado.semear_cardios(uuid) from public;
select privado.semear_cardios(id) from public.households;

-- contas que todo casal tem: Dinheiro em espécie e Outras pessoas
create or replace function privado.contas_padrao(h uuid, u uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from accounts where household_id = h and tipo = 'dinheiro') then
    insert into accounts (household_id, user_id, nome, tipo) values (h, u, 'Dinheiro em espécie', 'dinheiro');
  end if;
  if not exists (select 1 from accounts where household_id = h and tipo = 'pessoa') then
    insert into accounts (household_id, user_id, nome, tipo) values (h, u, 'Outras pessoas', 'pessoa');
  end if;
end $$;
revoke all on function privado.contas_padrao(uuid, uuid) from public;

create or replace function privado.contas_padrao_novo_casal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.papel = 'admin' then
    perform privado.contas_padrao(new.household_id, new.user_id);
    perform privado.semear_cardios(new.household_id);
  end if;
  return new;
end $$;
create trigger contas_padrao after insert on public.household_members
  for each row execute function privado.contas_padrao_novo_casal();

select privado.contas_padrao(h.id, (select m.user_id from public.household_members m where m.household_id = h.id order by (m.papel = 'admin') desc, m.entrou_em limit 1))
from public.households h where exists (select 1 from public.household_members m where m.household_id = h.id);
