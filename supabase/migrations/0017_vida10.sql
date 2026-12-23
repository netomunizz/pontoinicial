-- 0017 (Vida 10): metas INDIVIDUAIS (só quem cadastrou vê) e metas da semana no perfil (treinos e estudo).

alter table public.profiles add column meta_treinos_semana integer not null default 4 check (meta_treinos_semana between 0 and 14);
alter table public.profiles add column meta_estudo_semana_min integer not null default 300 check (meta_estudo_semana_min between 0 and 10080);
grant update (meta_treinos_semana, meta_estudo_semana_min) on public.profiles to authenticated;

create table public.metas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  titulo text not null check (char_length(trim(titulo)) between 1 and 80),
  area text not null check (char_length(trim(area)) between 1 and 40),
  categoria_id uuid references public.categories(id) on delete set null,
  alvo numeric(12,2) not null check (alvo > 0),
  atual numeric(12,2) not null default 0 check (atual >= 0),
  unidade text check (char_length(unidade) <= 20),
  prazo date,
  concluida_em timestamptz,
  criado_em timestamptz not null default now()
);
create index metas_user on public.metas (user_id);
create trigger auditar after insert or update or delete on public.metas for each row execute function privado.auditar();
alter table public.metas enable row level security;
-- só a própria pessoa: nem o par vê
create policy so_minhas on public.metas for all to authenticated
  using (user_id = auth.uid() and household_id = privado.meu_household())
  with check (user_id = auth.uid() and household_id = privado.meu_household());
revoke all on public.metas from anon;
grant select, insert, update, delete on public.metas to authenticated;
