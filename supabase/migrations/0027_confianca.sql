-- quem pagou a conta de verdade (pode ser diferente de quem é o responsável por ela)
alter table public.bills add column pago_por uuid references public.profiles(id);
update public.bills b set pago_por = coalesce((select t.responsavel_id from public.transactions t where t.id = b.transacao_id), b.responsavel_id)
 where b.status = 'paga';
create index bills_transacao on public.bills (transacao_id) where transacao_id is not null;

create or replace function public.pagar_conta(p_bill uuid, p_conta uuid default null, p_dia date default current_date) returns uuid
language plpgsql security definer set search_path = public as $$
declare b bills; t uuid;
begin
  select * into b from bills where id = p_bill and household_id = privado.meu_household() for update;
  if b.id is null then raise exception 'conta não encontrada'; end if;
  if b.status <> 'pendente' then raise exception 'conta já está %', b.status; end if;
  if p_dia is null then raise exception 'data inválida'; end if;
  if p_conta is null then
    update bills set status = 'paga', pago_sem_conta = true, pago_em = p_dia, pago_por = auth.uid() where id = b.id;
    return null;
  end if;
  t := public.lancar(p_conta, 'saida', b.valor, p_dia, b.descricao, b.categoria_id);
  update bills set status = 'paga', transacao_id = t, pago_em = p_dia, pago_por = auth.uid() where id = b.id;
  return t;
end $$;

create or replace function public.desfazer_pagamento(p_bill uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b bills;
begin
  select * into b from bills where id = p_bill and household_id = privado.meu_household() for update;
  if b.id is null or b.status <> 'paga' then raise exception 'conta não está paga'; end if;
  update bills set status = 'pendente', transacao_id = null, pago_sem_conta = false, pago_em = null, pago_por = null where id = b.id;
  if b.transacao_id is not null then
    update transactions set estornado_em = now(), estornado_por = auth.uid() where id = b.transacao_id and estornado_em is null;
  end if;
end $$;

-- corrige quem pagou, na conta e na saída do dinheiro ao mesmo tempo
create function public.trocar_pagador(p_bill uuid, p_pessoa uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b bills;
begin
  select * into b from bills where id = p_bill and household_id = privado.meu_household() for update;
  if b.id is null or b.status <> 'paga' then raise exception 'conta não está paga'; end if;
  perform privado.exigir_responsavel(b.household_id, p_pessoa);
  update bills set pago_por = p_pessoa where id = b.id;
  update transactions set responsavel_id = p_pessoa where id = b.transacao_id;
end $$;

-- trava o cartão: dois toques ao mesmo tempo não pagam a mesma fatura duas vezes
create or replace function public.pagar_fatura(p_cartao uuid, p_competencia date, p_conta uuid,
  p_valor numeric default null, p_dia date default current_date) returns uuid
language plpgsql security definer set search_path = public as $$
declare c credit_cards; a accounts; rest numeric(14,2); v numeric(14,2); t uuid;
begin
  select * into c from credit_cards where id = p_cartao and household_id = privado.meu_household() for update;
  if c.id is null then raise exception 'cartão não encontrado'; end if;
  select restante into rest from faturas where cartao_id = c.id and competencia = date_trunc('month', p_competencia)::date;
  v := coalesce(p_valor, rest);
  if v is null or v <= 0 or v <> round(v, 2) then raise exception 'nada a pagar nesta fatura'; end if;
  if v > coalesce(rest, 0) then raise exception 'valor maior que o restante da fatura'; end if;
  if p_conta is null then
    insert into card_payments (household_id, cartao_id, competencia, transacao_id, valor, user_id)
    values (c.household_id, c.id, date_trunc('month', p_competencia)::date, null, v, auth.uid());
    return null;
  end if;
  a := privado.exigir_conta_minha(p_conta);
  insert into transactions (household_id, user_id, conta_id, tipo, valor, dia, descricao)
  values (a.household_id, auth.uid(), a.id, 'fatura', -v, p_dia, 'Fatura ' || c.nome || ' ' || to_char(p_competencia, 'MM/YYYY'))
  returning id into t;
  insert into card_payments (household_id, cartao_id, competencia, transacao_id, valor, user_id)
  values (a.household_id, c.id, date_trunc('month', p_competencia)::date, t, v, auth.uid());
  return t;
end $$;

-- hora exata de cada pagamento, para saber qual foi o último
alter table public.card_payments alter column criado_em set default clock_timestamp();

-- desfaz várias de uma vez: ou desfaz todas, ou nenhuma. Na fatura, só o último pagamento feito nela.
create function public.desfazer_varias(p_contas jsonb, p_faturas jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare x jsonb; cp card_payments; n int := 0;
begin
  if jsonb_array_length(coalesce(p_contas, '[]')) + jsonb_array_length(coalesce(p_faturas, '[]')) not between 1 and 100 then raise exception 'escolha de 1 a 100 contas'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_contas, '[]')) loop
    perform public.desfazer_pagamento((x ->> 'id')::uuid); n := n + 1;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p_faturas, '[]')) loop
    perform 1 from credit_cards where id = (x ->> 'cartao')::uuid and household_id = privado.meu_household() for update;
    if not found then raise exception 'cartão não encontrado'; end if;
    select p.* into cp from card_payments p left join transactions t on t.id = p.transacao_id
     where p.cartao_id = (x ->> 'cartao')::uuid and p.competencia = date_trunc('month', (x ->> 'competencia')::date)::date
       and p.household_id = privado.meu_household() and p.desfeito_em is null and t.estornado_em is null
     order by p.criado_em desc, p.id limit 1;
    if cp.id is null then raise exception 'essa fatura não tem pagamento para desfazer'; end if;
    update card_payments set desfeito_em = now() where id = cp.id;
    update transactions set estornado_em = now(), estornado_por = auth.uid() where id = cp.transacao_id and estornado_em is null;
    n := n + 1;
  end loop;
  return n;
end $$;

-- compra que já está numa fatura paga não pode sumir nem mudar de valor: a fatura ficaria "paga a mais"
create function privado.exigir_fatura_aberta(p_compra uuid) returns void
language plpgsql security definer set search_path = public as $$
declare comp date; c uuid;
begin
  select cartao_id into c from card_purchases where id = p_compra;
  perform 1 from credit_cards where id = c for update;
  select min(p.competencia) into comp from installments i
    join card_payments p on p.cartao_id = i.cartao_id and p.competencia = i.competencia and p.desfeito_em is null
    left join transactions t on t.id = p.transacao_id
   where i.compra_id = p_compra and t.estornado_em is null;
  if comp is not null then
    raise exception 'a fatura de % já foi paga: desfaça o pagamento dela antes', to_char(comp, 'MM/YYYY');
  end if;
end $$;

create or replace function public.estornar_compra(p_compra uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from card_purchases where id = p_compra and household_id = privado.meu_household() and estornado_em is null) then
    raise exception 'compra não encontrada ou já estornada'; end if;
  if exists (select 1 from shared_expenses where compra_id = p_compra and estornado_em is null) then
    raise exception 'é uma despesa da casa antiga: desfaça pela divisão do casal';
  end if;
  perform privado.exigir_fatura_aberta(p_compra);
  update card_purchases set estornado_em = now()
  where id = p_compra and household_id = privado.meu_household() and estornado_em is null;
  if not found then raise exception 'compra não encontrada ou já estornada'; end if;
end $$;

create or replace function public.editar_compra(p_compra uuid, p_descricao text, p_valor numeric, p_parcelas int,
  p_dia date, p_categoria uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare cp card_purchases; c credit_cards; base numeric(14,2); resto numeric(14,2); comp date; i int;
begin
  select * into cp from card_purchases where id = p_compra and household_id = privado.meu_household() for update;
  if cp.id is null then raise exception 'compra não encontrada'; end if;
  if cp.estornado_em is not null then raise exception 'compra desfeita não pode ser editada'; end if;
  if exists (select 1 from shared_expenses where compra_id = cp.id and estornado_em is null) then
    raise exception 'é uma despesa da casa antiga: desfaça pela divisão do casal'; end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  if p_parcelas is null or p_parcelas not between 1 and 48 then raise exception 'parcelas entre 1 e 48'; end if;
  if p_dia is null then raise exception 'data inválida'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  if p_valor = cp.valor_total and p_parcelas = cp.parcelas and p_dia = cp.dia_compra then
    -- só nome ou categoria: as parcelas ficam como estão
    update card_purchases set descricao = coalesce(nullif(trim(p_descricao), ''), 'Compra'), categoria_id = p_categoria where id = cp.id;
    return;
  end if;
  perform privado.exigir_fatura_aberta(cp.id);
  select * into c from credit_cards where id = cp.cartao_id;
  update card_purchases
     set descricao = coalesce(nullif(trim(p_descricao), ''), 'Compra'), valor_total = p_valor, parcelas = p_parcelas,
         dia_compra = p_dia, categoria_id = p_categoria
   where id = cp.id;
  delete from installments where compra_id = cp.id;
  base := trunc(p_valor / p_parcelas, 2);
  resto := p_valor - base * p_parcelas;
  comp := privado.competencia_compra(p_dia, c.dia_fechamento, c.dia_vencimento);
  for i in 1..p_parcelas loop
    insert into installments (household_id, compra_id, cartao_id, numero, valor, competencia)
    values (cp.household_id, cp.id, c.id, i, base + case when i = 1 then resto else 0 end, (comp + (i - 1) * interval '1 month')::date);
  end loop;
end $$;

-- lançar já dizendo de quem é: uma gravação só (antes eram duas, e a segunda podia falhar)
create function public.lancar_por(p_pessoa uuid, p_conta uuid, p_tipo text, p_valor numeric, p_dia date, p_descricao text, p_categoria uuid default null) returns uuid
language plpgsql security invoker set search_path = public as $$
declare t uuid;
begin
  t := public.lancar(p_conta, p_tipo, p_valor, p_dia, p_descricao, p_categoria);
  if p_pessoa is distinct from auth.uid() then perform public.definir_responsavel('lancamento', t, p_pessoa); end if;
  return t;
end $$;
create function public.comprar_por(p_pessoa uuid, p_cartao uuid, p_descricao text, p_valor numeric, p_parcelas int, p_dia date, p_categoria uuid default null) returns uuid
language plpgsql security invoker set search_path = public as $$
declare t uuid;
begin
  t := public.comprar_cartao(p_cartao, p_descricao, p_valor, p_parcelas, p_dia, p_categoria);
  if p_pessoa is distinct from auth.uid() then perform public.definir_responsavel('compra', t, p_pessoa); end if;
  return t;
end $$;
create function public.editar_compra_por(p_pessoa uuid, p_compra uuid, p_descricao text, p_valor numeric, p_parcelas int, p_dia date, p_categoria uuid default null) returns void
language plpgsql security invoker set search_path = public as $$
begin
  perform public.editar_compra(p_compra, p_descricao, p_valor, p_parcelas, p_dia, p_categoria);
  perform public.definir_responsavel('compra', p_compra, p_pessoa);
end $$;
-- editar também a conta de onde saiu ou onde entrou
create function public.editar_lancamento_por(p_pessoa uuid, p_transacao uuid, p_conta uuid, p_valor numeric, p_dia date, p_descricao text, p_categoria uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare a accounts;
begin
  perform public.editar_lancamento(p_transacao, p_valor, p_dia, p_descricao, p_categoria);
  perform public.definir_responsavel('lancamento', p_transacao, p_pessoa);
  if p_conta is distinct from (select conta_id from transactions where id = p_transacao) then
    a := privado.exigir_conta_minha(p_conta);
    if a.tipo = 'pessoa' then raise exception 'escolha uma conta de vocês'; end if;
    update transactions set conta_id = a.id where id = p_transacao;
  end if;
end $$;

-- Pix e transferência: valor, dia e descrição, nas duas pontas juntas
create function public.editar_transferencia(p_transferencia uuid, p_valor numeric, p_dia date, p_descricao text) returns void
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  if p_dia is null then raise exception 'data inválida'; end if;
  if nullif(trim(p_descricao), '') is null then raise exception 'informe a descrição'; end if;
  update transactions set valor = sign(valor) * p_valor, dia = p_dia, descricao = trim(p_descricao)
   where transferencia_id = p_transferencia and household_id = privado.meu_household() and tipo = 'transferencia' and estornado_em is null;
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'transferência não encontrada'; end if;
end $$;

-- apagar de vez só o que nunca foi usado; o que tem histórico continua podendo ser desativado
create function public.excluir_banco(p_tipo text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_tipo = 'conta' then delete from accounts where id = p_id and household_id = privado.meu_household();
  elsif p_tipo = 'cartao' then delete from credit_cards where id = p_id and household_id = privado.meu_household();
  else raise exception 'tipo inválido'; end if;
  if not found then raise exception 'não encontrado'; end if;
exception when foreign_key_violation then
  raise exception 'já tem lançamentos: use Desativar para guardar o histórico';
end $$;

-- uma fatura paga a mais não diminui a dívida das outras
create or replace view public.limites with (security_invoker = true) as
  select c.id as cartao_id, c.household_id, c.user_id, c.nome, c.limite, c.ativo, c.dia_fechamento, c.dia_vencimento,
         c.compartilhada, c.bandeira,
         coalesce((select sum(greatest(restante, 0)) from public.faturas f where f.cartao_id = c.id), 0)::numeric(14,2) as utilizado,
         (c.limite - coalesce((select sum(greatest(restante, 0)) from public.faturas f where f.cartao_id = c.id), 0))::numeric(14,2) as disponivel
  from public.credit_cards c;

revoke execute on function privado.exigir_fatura_aberta(uuid) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['trocar_pagador(uuid, uuid)', 'desfazer_varias(jsonb, jsonb)', 'lancar_por(uuid, uuid, text, numeric, date, text, uuid)',
    'comprar_por(uuid, uuid, text, numeric, int, date, uuid)', 'editar_compra_por(uuid, uuid, text, numeric, int, date, uuid)',
    'editar_lancamento_por(uuid, uuid, uuid, numeric, date, text, uuid)', 'editar_transferencia(uuid, numeric, date, text)', 'excluir_banco(text, uuid)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
