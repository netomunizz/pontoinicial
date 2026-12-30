-- Lembrete com começo e fim (ate) e treino com kg ou placas, séries feitas no dia.
alter table public.agenda add column ate date;
alter table public.agenda add constraint agenda_ate_periodo check (ate is null or (ate >= dia and ate <= dia + 366));
grant insert (ate), update (ate) on public.agenda to authenticated;

alter table public.workout_exercises add column unidade text not null default 'kg' check (unidade in ('kg', 'placas'));
alter table public.exercise_loads add column unidade text not null default 'kg' check (unidade in ('kg', 'placas'));
alter table public.workout_sessions add column series jsonb not null default '{}'
  check (jsonb_typeof(series) = 'object' and pg_column_size(series) < 4000);
