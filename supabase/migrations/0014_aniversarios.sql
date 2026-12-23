-- 0014 Data de nascimento: cada um informa a sua e o aniversário vira
-- uma data especial do casal na agenda (repete todo ano), sozinho.
alter table public.profiles add column nascimento date
  check (nascimento is null or nascimento between date '1900-01-01' and date '2100-01-01');
grant update (nascimento) on public.profiles to authenticated;

alter table public.agenda add column aniversario_de uuid references public.profiles(id) on delete cascade;
create unique index agenda_um_aniversario on public.agenda (aniversario_de) where aniversario_de is not null;
-- ninguém cria nem troca esse vínculo pela API: só a função abaixo
revoke insert, update on public.agenda from authenticated;
grant insert (household_id, user_id, compartilhado, tipo, titulo, dia, repete_anual, feito_em) on public.agenda to authenticated;
grant update (compartilhado, tipo, titulo, dia, repete_anual, feito_em) on public.agenda to authenticated;

create or replace function privado.sincronizar_aniversario(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles; h uuid;
begin
  select * into p from public.profiles where id = p_user;
  select household_id into h from public.household_members where user_id = p_user;
  if p.nascimento is null or h is null then
    delete from public.agenda where aniversario_de = p_user;
    return;
  end if;
  insert into public.agenda (household_id, user_id, compartilhado, tipo, titulo, dia, repete_anual, aniversario_de)
  values (h, p_user, true, 'data', left('Aniversário de ' || p.nome, 120), p.nascimento, true, p_user)
  on conflict (aniversario_de) where aniversario_de is not null
  do update set household_id = excluded.household_id, titulo = excluded.titulo, dia = excluded.dia, repete_anual = true, compartilhado = true;
end $$;
revoke execute on function privado.sincronizar_aniversario(uuid) from public, anon, authenticated;

create or replace function privado.aniversario_do_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform privado.sincronizar_aniversario(new.id); return new; end $$;
create or replace function privado.aniversario_do_membro() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform privado.sincronizar_aniversario(new.user_id); return new; end $$;
revoke execute on function privado.aniversario_do_perfil(), privado.aniversario_do_membro() from public, anon, authenticated;

create trigger aniversario after update of nascimento, nome on public.profiles
  for each row execute function privado.aniversario_do_perfil();
create trigger aniversario after insert on public.household_members
  for each row execute function privado.aniversario_do_membro();
