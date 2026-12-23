alter table public.daily_checkins add column treino_min integer check (treino_min between 1 and 600);
-- academia fechada: não treinou, mas também não foi descanso nem falta
alter table public.daily_checkins add column feriado boolean not null default false;
alter table public.daily_checkins add constraint daily_checkins_feriado_check check (not (feriado and coalesce(treino, false)));
