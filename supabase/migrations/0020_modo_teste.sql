-- Modo teste (só administrador): o administrador passa para um espaço de teste novo e vazio.
-- Tudo o que for lançado nele é do teste. Ao sair, o espaço de teste é apagado inteiro e ele volta ao espaço real.
-- Os dados reais nunca são tocados: só a "matrícula" (household_members) do administrador muda de lugar.

-- auditoria: ao apagar o espaço de teste inteiro, não registra cada linha apagada (o espaço some junto com o registro)
create or replace function privado.auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(coalesce(new, old));
begin
  if current_setting('vida.apagando_teste', true) = '1' then return coalesce(new, old); end if;
  insert into public.audit_logs (household_id, user_id, tabela, registro_id, acao, antes, depois)
  values ((r->>'household_id')::uuid, auth.uid(), tg_table_name, r->>'id', tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create table privado.modo_teste (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  household_real uuid not null references public.households(id) on delete cascade,
  household_teste uuid not null references public.households(id) on delete cascade,
  entrou_em timestamptz not null,   -- quando entrou no espaço real (para devolver igual)
  desde timestamptz not null default now()
);
revoke all on privado.modo_teste from public, anon, authenticated;

create function public.entrar_modo_teste() returns uuid
language plpgsql security definer set search_path = public as $$
declare m household_members; t uuid;
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  if exists (select 1 from privado.modo_teste where user_id = auth.uid()) then raise exception 'o modo teste já está ligado'; end if;
  select * into m from household_members where user_id = auth.uid();
  if m.household_id is null then raise exception 'sem grupo'; end if;
  if m.papel <> 'admin' then raise exception 'só o administrador pode usar o modo teste'; end if;
  delete from household_members where user_id = auth.uid();
  t := public.criar_household('Modo teste');
  insert into privado.modo_teste (user_id, household_real, household_teste, entrou_em) values (auth.uid(), m.household_id, t, m.entrou_em);
  return t;
end $$;

create function public.sair_modo_teste() returns void
language plpgsql security definer set search_path = public as $$
declare r privado.modo_teste; extras uuid[];
begin
  select * into r from privado.modo_teste where user_id = auth.uid();
  if r.user_id is null then raise exception 'o modo teste não está ligado'; end if;
  -- apaga o espaço de teste com tudo dentro (lançamentos, cartões, check-ins, quem entrou nele para testar)
  -- quem entrou no espaço de teste para simular o par (contas de teste zz.*) é apagado junto
  select coalesce(array_agg(m.user_id), '{}') into extras from household_members m join auth.users u on u.id = m.user_id
   where m.household_id = r.household_teste and m.user_id <> auth.uid() and u.email like 'zz.%@pontoinicial.app';
  delete from privado.modo_teste where user_id = auth.uid();
  perform set_config('vida.apagando_teste', '1', true);
  delete from households where id = r.household_teste;
  perform set_config('vida.apagando_teste', '0', true);
  insert into household_members (household_id, user_id, papel, entrou_em) values (r.household_real, auth.uid(), 'admin', r.entrou_em);
  delete from public.profiles where id = any(extras);
  delete from auth.users where id = any(extras);
end $$;

-- o app pergunta se está no modo teste (para mostrar a faixa "MODO TESTE")
create function public.modo_teste_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from privado.modo_teste where user_id = auth.uid())
$$;

revoke execute on function public.entrar_modo_teste(), public.sair_modo_teste(), public.modo_teste_ativo() from public, anon;
grant execute on function public.entrar_modo_teste(), public.sair_modo_teste(), public.modo_teste_ativo() to authenticated;
