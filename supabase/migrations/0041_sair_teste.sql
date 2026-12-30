-- Pedido recebido continua protegido, mas some junto quando o espaço inteiro é apagado (sair do modo teste).
create or replace function privado.venda_recebida_fica() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.recebido_em is not null and exists (select 1 from households where id = old.household_id) then
    raise exception 'Venda já recebida: desfaça o recebimento antes de apagar.';
  end if;
  return old;
end $$;
