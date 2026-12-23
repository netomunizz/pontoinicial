-- no modo teste o aniversário continua no espaço real: o par não deixa de ver o lembrete
create or replace function privado.sincronizar_aniversario(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles; h uuid;
begin
  select * into p from public.profiles where id = p_user;
  select household_real into h from privado.modo_teste where user_id = p_user;
  if h is null then select household_id into h from public.household_members where user_id = p_user; end if;
  if p.nascimento is null or h is null then
    delete from public.agenda where aniversario_de = p_user;
    return;
  end if;
  insert into public.agenda (household_id, user_id, compartilhado, tipo, titulo, dia, repete_anual, aniversario_de)
  values (h, p_user, true, 'data', left('Aniversário de ' || p.nome, 120), p.nascimento, true, p_user)
  on conflict (aniversario_de) where aniversario_de is not null
  do update set household_id = excluded.household_id, titulo = excluded.titulo, dia = excluded.dia, repete_anual = true, compartilhado = true;
end $$;

-- quem entra no teste muda de espaço antes de o teste ser anotado: anotou, o aniversário volta para o real
create function privado.aniversario_do_teste() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform privado.sincronizar_aniversario(new.user_id); return new; end $$;
revoke execute on function privado.aniversario_do_teste() from public, anon, authenticated;
create trigger aniversario after insert on privado.modo_teste for each row execute function privado.aniversario_do_teste();

select privado.sincronizar_aniversario(user_id) from privado.modo_teste;
