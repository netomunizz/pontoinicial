-- Vida 11: calorias opcionais no treino e em cada cardio; contas a pagar lançadas N meses de uma vez.

alter table public.daily_checkins add column treino_kcal integer check (treino_kcal between 1 and 5000);

create or replace function privado.cardios_validos(j jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare e jsonb; m jsonb; k text;
begin
  if j is null or jsonb_typeof(j) <> 'array' or jsonb_array_length(j) > 10 then return false; end if;
  for e in select * from jsonb_array_elements(j) loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    if jsonb_typeof(e->'tipo') is distinct from 'string' or char_length(trim(e->>'tipo')) not between 1 and 40 then return false; end if;
    foreach k in array array['minutos', 'kcal'] loop
      m := e->k;
      if m is not null and jsonb_typeof(m) <> 'null' then
        if jsonb_typeof(m) <> 'number' then return false; end if;
        if (m::text)::numeric <> trunc((m::text)::numeric) then return false; end if;
        if k = 'minutos' and (m::text)::numeric not between 1 and 600 then return false; end if;
        if k = 'kcal' and (m::text)::numeric not between 1 and 5000 then return false; end if;
      end if;
    end loop;
    if exists (select 1 from jsonb_object_keys(e) x where x not in ('tipo', 'minutos', 'kcal')) then return false; end if;
  end loop;
  return true;
end $$;

-- "Lançar 12x": cria uma conta por mês, no mesmo dia, a partir do primeiro vencimento
create function public.criar_contas_mensais(p_descricao text, p_valor numeric, p_vencimento date, p_vezes int,
  p_categoria uuid default null, p_variavel boolean default false) returns integer
language plpgsql security definer set search_path = public as $$
declare i int;
begin
  if privado.meu_household() is null then raise exception 'sem grupo'; end if;
  if p_vezes is null or p_vezes not between 1 and 60 then raise exception 'quantidade de meses entre 1 e 60'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'valor inválido'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  for i in 0 .. p_vezes - 1 loop
    insert into bills (household_id, user_id, descricao, valor, vencimento, categoria_id, compartilhada, variavel)
    values (privado.meu_household(), auth.uid(), trim(p_descricao), p_valor, (p_vencimento + make_interval(months => i))::date,
            p_categoria, true, coalesce(p_variavel, false));
  end loop;
  return p_vezes;
end $$;
revoke execute on function public.criar_contas_mensais(text, numeric, date, int, uuid, boolean) from public, anon;
grant execute on function public.criar_contas_mensais(text, numeric, date, int, uuid, boolean) to authenticated;
