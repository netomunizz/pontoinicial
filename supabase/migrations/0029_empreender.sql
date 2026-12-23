-- espaço de cada um: datas de clientes e tarefas. Só o dono vê e mexe; sem auditoria (telefone de terceiros some de vez ao apagar).
create table public.empreender_datas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80),
  tipo text not null check (tipo in ('aniversario', 'bebe', 'outra')),
  ocasiao text check (char_length(ocasiao) <= 60),
  dia date not null check (dia between date '1900-01-01' and date '2200-01-01'),
  com_ano boolean not null default true,
  repete boolean not null default true,
  telefone text check (telefone ~ '^[0-9]{8,13}$'),
  comprou text not null default 'pessoa' check (comprou in ('pessoa', 'parente', 'ninguem')),
  comprador_nome text check (char_length(comprador_nome) <= 80),
  comprador_relacao text check (char_length(comprador_relacao) <= 40),
  comprador_telefone text check (comprador_telefone ~ '^[0-9]{8,13}$'),
  pedido text check (char_length(pedido) <= 300),
  avisar_dias int not null default 15 check (avisar_dias between 0 and 60),
  falado_ate date,
  criado_em timestamptz not null default now(),
  check (tipo <> 'outra' or nullif(btrim(ocasiao), '') is not null),
  check (tipo = 'outra' or repete),
  check (tipo <> 'bebe' or com_ano)
);
create table public.empreender_tarefas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 160),
  dia date,
  feito_em timestamptz,
  criado_em timestamptz not null default now()
);
create index empreender_datas_user on public.empreender_datas (user_id);
create index empreender_tarefas_user on public.empreender_tarefas (user_id);
alter table public.empreender_datas enable row level security;
alter table public.empreender_tarefas enable row level security;
create policy so_minhas on public.empreender_datas for all to authenticated
  using (user_id = auth.uid() and household_id = privado.meu_household()) with check (user_id = auth.uid() and household_id = privado.meu_household());
create policy so_minhas on public.empreender_tarefas for all to authenticated
  using (user_id = auth.uid() and household_id = privado.meu_household()) with check (user_id = auth.uid() and household_id = privado.meu_household());
revoke all on public.empreender_datas, public.empreender_tarefas from anon, authenticated;
grant select, delete on public.empreender_datas, public.empreender_tarefas to authenticated;
grant insert (nome, tipo, ocasiao, dia, com_ano, repete, telefone, comprou, comprador_nome, comprador_relacao, comprador_telefone, pedido, avisar_dias, falado_ate),
      update (nome, tipo, ocasiao, dia, com_ano, repete, telefone, comprou, comprador_nome, comprador_relacao, comprador_telefone, pedido, avisar_dias, falado_ate) on public.empreender_datas to authenticated;
grant insert (titulo, dia, feito_em), update (titulo, dia, feito_em) on public.empreender_tarefas to authenticated;

-- o histórico das metas (que são de cada um) também é só de quem escreveu
alter policy ver on public.audit_logs using (household_id = privado.meu_household() and (tabela <> 'metas' or user_id = auth.uid()));
