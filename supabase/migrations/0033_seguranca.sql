-- 0033 Correções da bateria de segurança de 23/12/2026.

-- Casal com no máximo 2 pessoas, contando quem está no modo teste.
-- Antes, enquanto o administrador estava no modo teste, uma terceira conta entrava com o código
-- e, na volta dele, o casal ficava com 3. A regra agora fica no banco, para qualquer caminho.
create or replace function privado.limite_casal() returns trigger
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform 1 from households where id = new.household_id for update;
  select (select count(*) from household_members where household_id = new.household_id)
       + (select count(*) from privado.modo_teste where household_real = new.household_id and user_id <> new.user_id)
    into n;
  if n >= 2 then raise exception 'grupo completo'; end if;
  return new;
end $$;
revoke execute on function privado.limite_casal() from public, anon, authenticated;
create trigger limite_casal before insert on public.household_members
  for each row execute function privado.limite_casal();

create or replace function public.entrar_household(p_codigo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  if exists (select 1 from household_members where user_id = auth.uid()) then
    raise exception 'você já faz parte de um grupo';
  end if;
  select id into h from households where codigo_convite = upper(trim(p_codigo));
  if h is null then raise exception 'código inválido'; end if;
  insert into household_members (household_id, user_id) values (h, auth.uid());
  return h;
end $$;

-- Histórico: não depende mais de uma variável de sessão para ser desligado.
-- Só deixa de registrar a exclusão de linhas de um espaço que já foi apagado (sair do modo teste),
-- porque o histórico daquele espaço some junto com ele.
create or replace function privado.auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(coalesce(new, old)); h uuid := (r->>'household_id')::uuid;
begin
  if tg_op = 'DELETE' and h is not null and not exists (select 1 from households where id = h) then return old; end if;
  insert into public.audit_logs (household_id, user_id, tabela, registro_id, acao, antes, depois)
  values (h, auth.uid(), tg_table_name, r->>'id', tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create or replace function public.sair_modo_teste() returns void
language plpgsql security definer set search_path = public as $$
declare r privado.modo_teste; extras uuid[];
begin
  select * into r from privado.modo_teste where user_id = auth.uid();
  if r.user_id is null then raise exception 'o modo teste não está ligado'; end if;
  -- quem entrou no espaço de teste para simular o par (contas de teste zz.*) é apagado junto
  select coalesce(array_agg(m.user_id), '{}') into extras from household_members m join auth.users u on u.id = m.user_id
   where m.household_id = r.household_teste and m.user_id <> auth.uid() and u.email like 'zz.%@pontoinicial.app';
  delete from privado.modo_teste where user_id = auth.uid();
  delete from households where id = r.household_teste;
  insert into household_members (household_id, user_id, papel, entrou_em) values (r.household_real, auth.uid(), 'admin', r.entrou_em);
  delete from public.profiles where id = any(extras);
  delete from auth.users where id = any(extras);
end $$;

-- Ninguém grava registro em nome de outra pessoa nem troca o dono de um registro.
create or replace function privado.travar_autor() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' and new.user_id is not null and new.user_id <> auth.uid() then
    raise exception using errcode = '42501', message = 'não é possível gravar em nome de outra pessoa';
  end if;
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception using errcode = '42501', message = 'não é possível trocar o dono do registro';
  end if;
  return new;
end $$;
revoke execute on function privado.travar_autor() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['accounts', 'credit_cards', 'agenda', 'exercicios', 'favoritos', 'study_subjects', 'study_topics'] loop
    execute format('create trigger travar_autor before insert or update on public.%I for each row execute function privado.travar_autor()', t);
  end loop;
end $$;

-- Valores e datas absurdos: NaN em qualquer número e datas fora de 1900 a 2200.
do $$ declare r record; begin
  for r in
    select c.table_name, c.column_name, c.data_type
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.data_type in ('numeric', 'date')
  loop
    if r.data_type = 'numeric' then
      execute format('alter table public.%I add constraint %I check (%I <> ''NaN''::numeric)',
        r.table_name, left(r.table_name || '_' || r.column_name || '_nan', 63), r.column_name);
    else
      execute format('alter table public.%I add constraint %I check (%I between ''1900-01-01'' and ''2200-12-31'')',
        r.table_name, left(r.table_name || '_' || r.column_name || '_faixa', 63), r.column_name);
    end if;
  end loop;
end $$;

-- Sobras dos privilégios padrão: TRUNCATE ignora o RLS, TRIGGER e REFERENCES não são usados pelo app.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
