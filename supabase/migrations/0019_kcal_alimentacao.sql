-- Calorias consumidas no dia (opcional), no check-in da alimentação.
alter table public.daily_checkins add column dieta_kcal integer check (dieta_kcal between 1 and 15000);
