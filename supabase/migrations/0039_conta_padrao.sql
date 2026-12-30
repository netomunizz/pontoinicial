-- Conta onde cada negócio costuma receber (vem escolhida ao receber um pedido).
alter table public.negocios add column conta_padrao uuid references public.accounts(id) on delete set null;

create function privado.conta_do_negocio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.conta_padrao is not null and not exists (select 1 from public.accounts where id = new.conta_padrao and household_id = new.household_id) then
    raise exception 'Conta não encontrada.';
  end if;
  return new;
end $$;
revoke execute on function privado.conta_do_negocio() from public, anon, authenticated;
create trigger conta_do_negocio before insert or update of conta_padrao on public.negocios for each row execute function privado.conta_do_negocio();

grant insert (conta_padrao), update (conta_padrao) on public.negocios to authenticated;
