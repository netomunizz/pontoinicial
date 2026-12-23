-- 0011 Fichas agrupam os treinos que já existem (workout_plans, com exercícios):
-- Ficha 1 > Peito e Tríceps (exercícios) > ...  A lista solta ficha_treinos sai.
alter table public.workout_plans add column grupo_id uuid references public.fichas(id) on delete set null;
create index workout_plans_grupo on public.workout_plans (grupo_id);

-- a ficha precisa ser da mesma pessoa do treino
create or replace function privado.validar_grupo_treino() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.grupo_id is not null and not exists (select 1 from fichas f where f.id = new.grupo_id and f.user_id = new.user_id) then
    raise exception 'ficha de outra pessoa' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger validar_grupo before insert or update of grupo_id, user_id on public.workout_plans
  for each row execute function privado.validar_grupo_treino();
revoke execute on function privado.validar_grupo_treino() from public, anon, authenticated;
grant update (grupo_id) on public.workout_plans to authenticated;

-- treinos da lista solta viram treinos de verdade dentro da ficha
update public.workout_plans w set grupo_id = t.ficha_id
  from public.ficha_treinos t join public.fichas f on f.id = t.ficha_id
 where w.user_id = f.user_id and w.nome = t.nome and w.grupo_id is null and w.ativo;
insert into public.workout_plans (household_id, user_id, nome, ordem, grupo_id)
select f.household_id, f.user_id, t.nome, t.ordem, f.id
  from public.ficha_treinos t join public.fichas f on f.id = t.ficha_id
 where not exists (select 1 from public.workout_plans w where w.grupo_id = f.id and w.nome = t.nome);
-- treinos antigos sem ficha entram na ficha em uso da pessoa
update public.workout_plans w set grupo_id = f.id
  from public.fichas f where f.user_id = w.user_id and f.ativa and w.grupo_id is null;

drop table public.ficha_treinos;
