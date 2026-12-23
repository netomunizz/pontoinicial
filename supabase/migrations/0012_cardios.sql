-- 0012 Vários cardios no mesmo dia, cada um com o tempo (minutos).
-- daily_checkins.cardios = [{"tipo":"Corrida","minutos":30}, {"tipo":"Bicicleta","minutos":20}]
-- cardio (sim/não) e cardio_tipo (o primeiro) continuam para os relatórios antigos.
create or replace function privado.cardios_validos(j jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare e jsonb; m jsonb;
begin
  if j is null or jsonb_typeof(j) <> 'array' or jsonb_array_length(j) > 10 then return false; end if;
  for e in select * from jsonb_array_elements(j) loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    if jsonb_typeof(e->'tipo') is distinct from 'string' or char_length(trim(e->>'tipo')) not between 1 and 40 then return false; end if;
    m := e->'minutos';
    if m is not null and jsonb_typeof(m) <> 'null' then
      if jsonb_typeof(m) <> 'number' then return false; end if;
      if (m::text)::numeric <> trunc((m::text)::numeric) or (m::text)::numeric not between 1 and 600 then return false; end if;
    end if;
    if exists (select 1 from jsonb_object_keys(e) k where k not in ('tipo', 'minutos')) then return false; end if;
  end loop;
  return true;
end $$;
-- usada na regra (check) da tabela: quem grava o check-in precisa poder executá-la
revoke execute on function privado.cardios_validos(jsonb) from public, anon;
grant execute on function privado.cardios_validos(jsonb) to authenticated;

alter table public.daily_checkins add column cardios jsonb not null default '[]'::jsonb;
update public.daily_checkins set cardios = jsonb_build_array(jsonb_build_object('tipo', cardio_tipo))
 where cardio_tipo is not null;
alter table public.daily_checkins add constraint daily_checkins_cardios_check check (privado.cardios_validos(cardios));
