-- Isola de vez cada espaço (casal real x modo teste):
-- 1) "um por pessoa por dia" passa a valer DENTRO do espaço (check-in, peso, cargas);
-- 2) editar/apagar só alcança linhas do espaço em que a pessoa está agora.

alter table public.daily_checkins drop constraint daily_checkins_user_id_dia_key;
alter table public.daily_checkins add constraint daily_checkins_espaco_user_dia_key unique (household_id, user_id, dia);
alter table public.body_metrics drop constraint body_metrics_user_id_dia_key;
alter table public.body_metrics add constraint body_metrics_espaco_user_dia_key unique (household_id, user_id, dia);
alter table public.exercise_loads drop constraint exercise_loads_user_id_nome_dia_key;
alter table public.exercise_loads add constraint exercise_loads_espaco_user_nome_dia_key unique (household_id, user_id, nome, dia);

do $$
declare p record;
begin
  for p in
    select pol.schemaname, pol.tablename, pol.policyname, pol.qual
    from pg_policies pol
    where pol.schemaname = 'public' and pol.cmd in ('UPDATE', 'DELETE') and pol.qual is not null
      and pol.qual not like '%meu_household%'
      and exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = pol.tablename and c.column_name = 'household_id')
  loop
    execute format('alter policy %I on public.%I using ((%s) and household_id = privado.meu_household())', p.policyname, p.tablename, p.qual);
  end loop;
end $$;
