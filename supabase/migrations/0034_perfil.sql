-- datas do casal no espaço (os dois editam) e histórico da meta de água (meta nova vale daqui pra frente)
alter table public.households add column juntos_desde date, add column casados_desde date;
alter table public.households add constraint juntos_desde_ok check (juntos_desde between '1900-01-01' and '2200-12-31'),
  add constraint casados_desde_ok check (casados_desde between '1900-01-01' and '2200-12-31');

create function public.salvar_datas_casal(p_juntos date, p_casados date) returns void
language plpgsql security definer set search_path = public as $$
declare h uuid := privado.meu_household(); hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if auth.uid() is null or h is null then raise exception 'Sem acesso.'; end if;
  if p_juntos > hoje or p_casados > hoje then raise exception 'A data não pode ser no futuro.'; end if;
  if p_juntos < '1900-01-01' or p_casados < '1900-01-01' then raise exception 'Data inválida.'; end if;
  if p_juntos is not null and p_casados is not null and p_casados < p_juntos then raise exception 'Casados desde não pode ser antes de juntos desde.'; end if;
  update households set juntos_desde = p_juntos, casados_desde = p_casados where id = h;
end $$;
revoke execute on function public.salvar_datas_casal(date, date) from public, anon;
grant execute on function public.salvar_datas_casal(date, date) to authenticated;

-- quem já tinha a data em Datas especiais: namoro vira "juntos", casamento vira "casados"
update public.households h set
  casados_desde = (select min(a.dia) from public.agenda a where a.household_id = h.id and a.tipo = 'data' and a.repete_anual and a.titulo ~* 'casament'),
  juntos_desde = coalesce(
    (select min(a.dia) from public.agenda a where a.household_id = h.id and a.tipo = 'data' and a.repete_anual and a.titulo ~* 'namoro'),
    (select min(a.dia) from public.agenda a where a.household_id = h.id and a.tipo = 'data' and a.repete_anual and a.titulo ~* 'casament'));

create table public.metas_agua (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  desde date not null check (desde between '1900-01-01' and '2200-12-31'),
  ml integer not null check (ml between 500 and 8000),
  criado_em timestamptz not null default now(),
  unique (user_id, desde)
);
alter table public.metas_agua enable row level security;
create policy ver on public.metas_agua for select to authenticated using (household_id = privado.meu_household());
revoke all on public.metas_agua from anon, authenticated;
grant select on public.metas_agua to authenticated;

-- trocou a meta no Perfil: guarda a antiga (se ainda não havia histórico) e a nova a partir de hoje
create function privado.historico_agua() returns trigger
language plpgsql security definer set search_path = public as $$
declare h uuid; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.meta_agua_ml is not distinct from old.meta_agua_ml then return new; end if;
  select household_real into h from privado.modo_teste where user_id = new.id;
  if h is null then select household_id into h from public.household_members where user_id = new.id; end if;
  if h is null then return new; end if;
  if not exists (select 1 from public.metas_agua where user_id = new.id) then
    insert into public.metas_agua (household_id, user_id, desde, ml) values (h, new.id, '1900-01-01', old.meta_agua_ml);
  end if;
  insert into public.metas_agua (household_id, user_id, desde, ml) values (h, new.id, hoje, new.meta_agua_ml)
  on conflict (user_id, desde) do update set ml = excluded.ml, household_id = excluded.household_id;
  return new;
end $$;
revoke execute on function privado.historico_agua() from public, anon, authenticated;
create trigger historico_agua after update of meta_agua_ml on public.profiles for each row execute function privado.historico_agua();
