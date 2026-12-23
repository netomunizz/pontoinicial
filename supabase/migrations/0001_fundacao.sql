-- 0001 Fundação: casal (household), perfis, membros, auditoria,
-- check-in diário e água. Segurança no padrão deus-provera.
-- Aplicado por scripts/migrar.mjs dentro de uma transação.

create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated;

-- tabelas
create table public.households (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 60),
  codigo_convite text not null unique default upper(encode(extensions.gen_random_bytes(6), 'hex')),
  criado_em timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 60),
  meta_agua_ml integer not null default 2000 check (meta_agua_ml between 500 and 8000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  papel text not null default 'membro' check (papel in ('admin', 'membro')),
  entrou_em timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- funções internas (fora da API)
create or replace function privado.meu_household() returns uuid
language sql stable security definer set search_path = public as $$
  select household_id from public.household_members where user_id = auth.uid()
$$;

create or replace function privado.mesmo_household(alvo uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.household_members a
    join public.household_members b on b.household_id = a.household_id
    where a.user_id = auth.uid() and b.user_id = alvo)
$$;

-- novo usuário em auth.users → cria perfil
create or replace function privado.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nome)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'nome'), ''), split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function privado.novo_usuario();

create or replace function privado.tocar_atualizado() returns trigger
language plpgsql set search_path = public as $$
begin new.atualizado_em := now(); return new; end $$;
create trigger tocar before update on public.profiles
  for each row execute function privado.tocar_atualizado();

-- auditoria (histórico de alterações)
create table public.audit_logs (
  id bigint generated always as identity primary key,
  household_id uuid references public.households(id) on delete cascade,
  user_id uuid,
  tabela text not null,
  registro_id text not null,
  acao text not null check (acao in ('INSERT', 'UPDATE', 'DELETE')),
  antes jsonb,
  depois jsonb,
  em timestamptz not null default now()
);
create index audit_logs_household_em on public.audit_logs (household_id, em desc);

create or replace function privado.auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_logs (household_id, user_id, tabela, registro_id, acao, antes, depois)
  values ((r->>'household_id')::uuid, auth.uid(), tg_table_name, r->>'id', tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

-- registros do dia a dia
create table public.daily_checkins (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  dia date not null,
  treino boolean,
  cardio boolean,
  dieta text check (dieta in ('seguiu', 'parcial', 'nao')),   -- null = não registrado
  sono_horas numeric(4,2) check (sono_horas between 0 and 24),
  estudo_min integer check (estudo_min between 0 and 1440),
  peso_kg numeric(5,2) check (peso_kg between 20 and 400),
  observacao text check (char_length(observacao) <= 1000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (user_id, dia)
);
create index daily_checkins_household_dia on public.daily_checkins (household_id, dia desc);
create trigger tocar before update on public.daily_checkins
  for each row execute function privado.tocar_atualizado();
create trigger auditar after insert or update or delete on public.daily_checkins
  for each row execute function privado.auditar();

create table public.water_logs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  dia date not null,
  ml integer not null check (ml between 1 and 5000),
  criado_em timestamptz not null default now()
);
create index water_logs_household_dia on public.water_logs (household_id, dia desc);
create trigger auditar after insert or update or delete on public.water_logs
  for each row execute function privado.auditar();

-- RPCs públicas: criar casal / entrar com convite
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
  return h;
end $$;

create or replace function public.entrar_household(p_codigo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  if exists (select 1 from household_members where user_id = auth.uid()) then
    raise exception 'você já faz parte de um grupo';
  end if;
  select id into h from households where codigo_convite = upper(trim(p_codigo));
  if h is null then raise exception 'código inválido'; end if;
  if (select count(*) from household_members where household_id = h) >= 2 then
    raise exception 'grupo completo';
  end if;
  insert into household_members (household_id, user_id) values (h, auth.uid());
  return h;
end $$;

-- RLS
alter table public.households enable row level security;
alter table public.profiles enable row level security;
alter table public.household_members enable row level security;
alter table public.audit_logs enable row level security;
alter table public.daily_checkins enable row level security;
alter table public.water_logs enable row level security;

create policy ver on public.households for select to authenticated
  using (id = privado.meu_household());

create policy ver on public.profiles for select to authenticated
  using (id = auth.uid() or privado.mesmo_household(id));
create policy editar_proprio on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy ver on public.household_members for select to authenticated
  using (household_id = privado.meu_household());

create policy ver on public.audit_logs for select to authenticated
  using (household_id = privado.meu_household());

-- transparência total no casal; escrita só do autor
create policy ver on public.daily_checkins for select to authenticated
  using (household_id = privado.meu_household());
create policy inserir on public.daily_checkins for insert to authenticated
  with check (user_id = auth.uid() and household_id = privado.meu_household());
create policy editar on public.daily_checkins for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and household_id = privado.meu_household());
create policy apagar on public.daily_checkins for delete to authenticated
  using (user_id = auth.uid());

create policy ver on public.water_logs for select to authenticated
  using (household_id = privado.meu_household());
create policy inserir on public.water_logs for insert to authenticated
  with check (user_id = auth.uid() and household_id = privado.meu_household());
create policy apagar on public.water_logs for delete to authenticated
  using (user_id = auth.uid());

-- privilégios
revoke execute on all functions in schema privado from public, anon, authenticated;
grant execute on function privado.meu_household(), privado.mesmo_household(uuid) to authenticated;
revoke execute on function public.criar_household(text), public.entrar_household(text) from public, anon;
grant execute on function public.criar_household(text), public.entrar_household(text) to authenticated;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon, public;
revoke truncate, references, trigger on all tables in schema public from authenticated;
-- tabelas só-leitura para o app (escrita só via RPC/gatilho)
revoke insert, update, delete on public.households, public.household_members, public.audit_logs from authenticated;
revoke insert, delete on public.profiles from authenticated;
revoke update on public.profiles from authenticated;
grant update (nome, meta_agua_ml) on public.profiles to authenticated;
