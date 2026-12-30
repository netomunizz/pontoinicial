-- Fatura paga com atraso: o que passou do valor da fatura vira gasto "Juros", saindo da mesma conta.
alter table public.card_payments add column juros numeric(14,2) not null default 0 check (juros >= 0),
  add column juros_id uuid references public.transactions(id) on delete set null;

create function privado.categoria_juros(h uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select id into c from categories where household_id = h and tipo = 'despesa' and nome = 'Juros';
  if c is null then
    insert into categories (household_id, tipo, nome, pai_id)
    values (h, 'despesa', 'Juros', (select id from categories where household_id = h and tipo = 'despesa' and nome = 'Dívidas' and pai_id is null))
    returning id into c;
  end if;
  update categories set ativa = true where id = c and not ativa;
  return c;
end $$;
revoke execute on function privado.categoria_juros(uuid) from public, anon, authenticated;

create function public.pagar_fatura_juros(p_cartao uuid, p_competencia date, p_conta uuid, p_pago numeric, p_dia date default current_date) returns numeric
language plpgsql security definer set search_path = public as $$
declare c credit_cards; rest numeric(14,2); j numeric(14,2); t uuid; tj uuid;
begin
  if p_conta is null then raise exception 'escolha a conta de onde saiu o dinheiro'; end if;
  select * into c from credit_cards where id = p_cartao and household_id = privado.meu_household();
  if c.id is null then raise exception 'cartão não encontrado'; end if;
  select restante into rest from faturas where cartao_id = c.id and competencia = date_trunc('month', p_competencia)::date;
  if p_pago is null or p_pago <> round(p_pago, 2) then raise exception 'valor inválido'; end if;
  if p_pago < coalesce(rest, 0) then raise exception 'o valor pago é menor que o que falta da fatura'; end if;
  if p_pago > coalesce(rest, 0) * 3 + 1000 then raise exception 'juros alto demais: confira o valor'; end if;
  t := public.pagar_fatura(c.id, p_competencia, p_conta, null, p_dia);
  j := p_pago - rest;
  if j > 0 then
    tj := public.lancar(p_conta, 'saida', j, p_dia, 'Juros fatura ' || c.nome || ' ' || to_char(p_competencia, 'MM/YYYY'), privado.categoria_juros(c.household_id));
    update card_payments set juros = j, juros_id = tj where transacao_id = t;
  end if;
  return j;
end $$;
revoke execute on function public.pagar_fatura_juros(uuid, date, uuid, numeric, date) from public, anon;
grant execute on function public.pagar_fatura_juros(uuid, date, uuid, numeric, date) to authenticated;

-- desfazer o pagamento desfaz os juros junto (vale para desfazer_fatura e desfazer_varias)
create function privado.desfazer_juros() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.desfeito_em is not null and old.desfeito_em is null and new.juros_id is not null then
    update transactions set estornado_em = now(), estornado_por = auth.uid() where id = new.juros_id and estornado_em is null;
  end if;
  return new;
end $$;
revoke execute on function privado.desfazer_juros() from public, anon, authenticated;
create trigger desfazer_juros after update of desfeito_em on public.card_payments for each row execute function privado.desfazer_juros();
