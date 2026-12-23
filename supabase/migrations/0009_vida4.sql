-- 0009 Vida 4: finanças só do casal (com "quem é o responsável"),
-- categorias em grupos (Moradia › Água…), check-in com tipo de treino,
-- cardio e "refeição livre", estudo com cronômetro e matéria dos dois.

-- finanças: tudo é do casal
update public.accounts set compartilhada = true where not compartilhada;
update public.credit_cards set compartilhada = true where not compartilhada;
update public.bills set compartilhada = true where not compartilhada;
update public.recurring_expenses set compartilhada = true where not compartilhada;
update public.favoritos set user_id = null where user_id is not null;
update public.debts set compartilhada = true where not compartilhada;
alter table public.accounts alter column compartilhada set default true;
alter table public.credit_cards alter column compartilhada set default true;
alter table public.bills alter column compartilhada set default true;
alter table public.recurring_expenses alter column compartilhada set default true;
alter table public.debts alter column compartilhada set default true;

create or replace function privado.sempre_do_casal() returns trigger
language plpgsql set search_path = public as $$
begin
  new.compartilhada := true;
  return new;
end $$;
create trigger sempre_do_casal before insert or update on public.accounts for each row execute function privado.sempre_do_casal();
create trigger sempre_do_casal before insert or update on public.credit_cards for each row execute function privado.sempre_do_casal();
create trigger sempre_do_casal before insert or update on public.bills for each row execute function privado.sempre_do_casal();
create trigger sempre_do_casal before insert or update on public.recurring_expenses for each row execute function privado.sempre_do_casal();
create trigger sempre_do_casal before insert or update on public.debts for each row execute function privado.sempre_do_casal();

-- responsável (quem pagou / quem recebeu)
alter table public.transactions add column responsavel_id uuid references public.profiles(id);
alter table public.card_purchases add column responsavel_id uuid references public.profiles(id);
alter table public.bills add column responsavel_id uuid references public.profiles(id);
alter table public.recurring_expenses add column responsavel_id uuid references public.profiles(id);
update public.transactions set responsavel_id = user_id where responsavel_id is null;
update public.card_purchases set responsavel_id = user_id where responsavel_id is null;
update public.recurring_expenses set responsavel_id = user_id where responsavel_id is null;
update public.bills b set responsavel_id = coalesce((select r.responsavel_id from public.recurring_expenses r where r.id = b.recorrencia_id), b.user_id)
 where responsavel_id is null;

create or replace function privado.exigir_responsavel(h uuid, p uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from household_members where household_id = h and user_id = p) then
    raise exception 'o responsável precisa ser alguém do casal';
  end if;
end $$;

create or replace function privado.responsavel_padrao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.responsavel_id := coalesce(new.responsavel_id, new.user_id);
  perform privado.exigir_responsavel(new.household_id, new.responsavel_id);
  return new;
end $$;

create or replace function privado.responsavel_padrao_conta() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.responsavel_id is null and new.recorrencia_id is not null then
    select responsavel_id into new.responsavel_id from recurring_expenses where id = new.recorrencia_id;
  end if;
  new.responsavel_id := coalesce(new.responsavel_id, new.user_id);
  perform privado.exigir_responsavel(new.household_id, new.responsavel_id);
  return new;
end $$;

create trigger responsavel before insert or update of responsavel_id on public.transactions for each row execute function privado.responsavel_padrao();
create trigger responsavel before insert or update of responsavel_id on public.card_purchases for each row execute function privado.responsavel_padrao();
create trigger responsavel before insert or update of responsavel_id on public.recurring_expenses for each row execute function privado.responsavel_padrao();
create trigger responsavel before insert or update of responsavel_id on public.bills for each row execute function privado.responsavel_padrao_conta();

alter table public.transactions alter column responsavel_id set not null;
alter table public.card_purchases alter column responsavel_id set not null;
alter table public.bills alter column responsavel_id set not null;
alter table public.recurring_expenses alter column responsavel_id set not null;

-- troca o responsável de um lançamento, transferência, compra, conta a pagar ou recorrência
create or replace function public.definir_responsavel(p_tipo text, p_id uuid, p_pessoa uuid) returns void
language plpgsql security definer set search_path = public as $$
declare h uuid := privado.meu_household(); n integer;
begin
  if h is null then raise exception 'sem grupo'; end if;
  perform privado.exigir_responsavel(h, p_pessoa);
  if p_tipo = 'lancamento' then
    update transactions set responsavel_id = p_pessoa
     where household_id = h and (id = p_id or transferencia_id = p_id
       or transferencia_id = (select x.transferencia_id from transactions x where x.id = p_id and x.household_id = h));
  elsif p_tipo = 'compra' then
    update card_purchases set responsavel_id = p_pessoa where household_id = h and id = p_id;
  elsif p_tipo = 'conta' then
    update bills set responsavel_id = p_pessoa where household_id = h and id = p_id;
  elsif p_tipo = 'recorrencia' then
    update recurring_expenses set responsavel_id = p_pessoa where household_id = h and id = p_id;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'não encontrado'; end if;
    update bills set responsavel_id = p_pessoa where household_id = h and recorrencia_id = p_id and status = 'pendente';
    return;
  else
    raise exception 'tipo inválido';
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'não encontrado'; end if;
end $$;

-- os dois podem corrigir/desfazer qualquer lançamento do casal
create or replace function public.estornar(p_transacao uuid) returns void
language plpgsql security definer set search_path = public as $$
declare tr transactions;
begin
  select * into tr from transactions where id = p_transacao and household_id = privado.meu_household();
  if tr.id is null then raise exception 'lançamento não encontrado'; end if;
  if tr.estornado_em is not null then raise exception 'já estornado'; end if;
  if exists (select 1 from bills where transacao_id = tr.id and status = 'paga') then
    raise exception 'lançamento de conta paga: desfaça o pagamento da conta';
  end if;
  if exists (select 1 from shared_expenses where transacao_id = tr.id and estornado_em is null) then
    raise exception 'é uma despesa da casa antiga: desfaça pela divisão do casal';
  end if;
  update transactions set estornado_em = now(), estornado_por = auth.uid()
  where id = tr.id or (tr.transferencia_id is not null and transferencia_id = tr.transferencia_id);
end $$;

create or replace function public.estornar_compra(p_compra uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from shared_expenses where compra_id = p_compra and estornado_em is null) then
    raise exception 'é uma despesa da casa antiga: desfaça pela divisão do casal';
  end if;
  update card_purchases set estornado_em = now()
  where id = p_compra and household_id = privado.meu_household() and estornado_em is null;
  if not found then raise exception 'compra não encontrada ou já estornada'; end if;
end $$;

create or replace function public.desfazer_pagamento(p_bill uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b bills;
begin
  select * into b from bills where id = p_bill and household_id = privado.meu_household() for update;
  if b.id is null or b.status <> 'paga' then raise exception 'conta não está paga'; end if;
  if b.transacao_id is not null then
    update bills set status = 'pendente', transacao_id = null, pago_em = null where id = b.id;
    update transactions set estornado_em = now(), estornado_por = auth.uid() where id = b.transacao_id;
  else
    update bills set status = 'pendente', pago_sem_conta = false, pago_em = null where id = b.id;
  end if;
end $$;

create or replace function public.encerrar_recorrencia(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update recurring_expenses set ativa = false where id = p_id and household_id = privado.meu_household();
  if not found then raise exception 'recorrência não encontrada'; end if;
  update bills set status = 'cancelada' where recorrencia_id = p_id and status = 'pendente' and vencimento > current_date;
end $$;

create or replace function public.editar_lancamento(p_transacao uuid, p_valor numeric, p_dia date,
  p_descricao text, p_categoria uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare tr transactions;
begin
  select * into tr from transactions where id = p_transacao and household_id = privado.meu_household() for update;
  if tr.id is null then raise exception 'lançamento não encontrado'; end if;
  if tr.estornado_em is not null then raise exception 'lançamento desfeito não pode ser editado'; end if;
  if tr.tipo not in ('entrada','saida') then raise exception 'só entradas e saídas podem ser editadas: desfaça e lance de novo'; end if;
  if exists (select 1 from bills where transacao_id = tr.id and status = 'paga') then
    raise exception 'esse lançamento é o pagamento de uma conta: desfaça o pagamento em Contas a pagar'; end if;
  if exists (select 1 from shared_expenses where transacao_id = tr.id and estornado_em is null) then
    raise exception 'é uma despesa da casa antiga: desfaça pela divisão do casal'; end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  if p_dia is null then raise exception 'data inválida'; end if;
  if nullif(trim(p_descricao), '') is null then raise exception 'informe a descrição'; end if;
  perform privado.exigir_categoria(p_categoria, case tr.tipo when 'entrada' then 'receita' else 'despesa' end);
  update transactions
     set valor = case tr.tipo when 'entrada' then p_valor else -p_valor end,
         dia = p_dia, descricao = trim(p_descricao), categoria_id = p_categoria
   where id = tr.id;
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

-- categorias em grupos: Moradia › Água, Transporte › Seguro veicular
alter table public.categories add column pai_id uuid references public.categories(id) on delete restrict;
create index categories_pai on public.categories (pai_id) where pai_id is not null;

create or replace function privado.validar_categoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare p categories;
begin
  if new.pai_id is null then return new; end if;
  if new.pai_id = new.id then raise exception 'uma categoria não pode ser grupo dela mesma'; end if;
  select * into p from categories where id = new.pai_id;
  if p.id is null or p.household_id <> new.household_id or p.tipo <> new.tipo then raise exception 'grupo inválido'; end if;
  if p.pai_id is not null then raise exception 'o grupo escolhido já é uma subcategoria'; end if;
  if exists (select 1 from categories where pai_id = new.id) then raise exception 'essa categoria é um grupo: não pode ficar dentro de outro'; end if;
  return new;
end $$;
create trigger validar before insert or update of pai_id, tipo on public.categories for each row execute function privado.validar_categoria();
grant update (pai_id) on public.categories to authenticated;

create or replace function privado.semear_categorias(h uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g record;
begin
  insert into categories (household_id, tipo, nome)
  select h, t, n from (values
    ('receita','Salário'),('receita','Renda extra'),('receita','Serviços'),('receita','Investimentos'),('receita','Empréstimo'),('receita','Outros'),
    ('despesa','Alimentação'),('despesa','Moradia'),('despesa','Transporte'),('despesa','Saúde'),('despesa','Educação'),
    ('despesa','Lazer'),('despesa','Compras'),('despesa','Assinaturas'),('despesa','Dívidas'),('despesa','Outros')
  ) v(t, n)
  on conflict do nothing;

  -- nomes antigos que viram subcategoria
  update categories set nome = 'Seguro veicular'
   where household_id = h and tipo = 'despesa' and nome = 'Seguros' and pai_id is null
     and not exists (select 1 from categories x where x.household_id = h and x.tipo = 'despesa' and x.nome = 'Seguro veicular');
  update categories set nome = 'Manutenção do veículo'
   where household_id = h and tipo = 'despesa' and nome = 'Veículos' and pai_id is null
     and not exists (select 1 from categories x where x.household_id = h and x.tipo = 'despesa' and x.nome = 'Manutenção do veículo');

  for g in select * from (values
    ('Moradia','Aluguel'),('Moradia','Condomínio'),('Moradia','Água'),('Moradia','Luz'),('Moradia','Internet'),('Moradia','Gás'),
    ('Moradia','Manutenção da casa'),
    ('Transporte','Combustível'),('Transporte','Seguro veicular'),('Transporte','Manutenção do veículo'),
    ('Transporte','IPVA e licenciamento'),('Transporte','Uber e táxi'),('Transporte','Estacionamento'),
    ('Alimentação','Mercado'),('Alimentação','Restaurante'),('Alimentação','Delivery'),('Alimentação','Lanche'),('Alimentação','Feira'),
    ('Saúde','Farmácia'),('Saúde','Consultas e exames'),('Saúde','Plano de saúde'),('Saúde','Academia'),
    ('Educação','Cursos'),('Educação','Livros'),
    ('Lazer','Passeios'),('Lazer','Viagens'),
    ('Compras','Roupas'),('Compras','Casa e decoração'),('Compras','Eletrônicos'),('Compras','Presentes'),
    ('Assinaturas','Streaming'),('Assinaturas','Celular')
  ) v(grupo, nome) loop
    update categories c set pai_id = p.id
      from categories p
     where p.household_id = h and p.tipo = 'despesa' and p.nome = g.grupo and p.pai_id is null
       and c.household_id = h and c.tipo = 'despesa' and c.nome = g.nome and c.pai_id is null
       and not exists (select 1 from categories k where k.pai_id = c.id);
    insert into categories (household_id, tipo, nome, pai_id)
    select h, 'despesa', g.nome, p.id from categories p
     where p.household_id = h and p.tipo = 'despesa' and p.nome = g.grupo and p.pai_id is null
    on conflict do nothing;
  end loop;
end $$;
select privado.semear_categorias(id) from public.households;

create or replace function privado.semear_favoritos(h uuid) returns void
language sql security definer set search_path = public as $$
  insert into favoritos (household_id, user_id, nome, tipo, categoria_id, ordem)
  select h, null, f.nome, f.tipo, (select id from categories c where c.household_id = h and c.nome = f.cat and c.tipo = case f.tipo when 'entrada' then 'receita' else 'despesa' end), f.ordem
  from (values
    ('Salário','entrada','Salário',1), ('Dinheiro – outros','entrada','Outros',2),
    ('Internet – FBNet','saida','Internet',3), ('Água – Embasa','saida','Água',4), ('Luz – Coelba','saida','Luz',5),
    ('Seguro veicular – Protege','saida','Seguro veicular',6), ('Aluguel – Moradia','saida','Aluguel',7)
  ) f(nome, tipo, cat, ordem)
  where not exists (select 1 from favoritos x where x.household_id = h and x.nome = f.nome)
$$;
-- o atalho de aluguel existente passa a apontar para Moradia › Aluguel
update public.favoritos f set categoria_id = s.id
  from public.categories s join public.categories g on g.id = s.pai_id
 where f.categoria_id = g.id and g.nome = 'Moradia' and s.nome = 'Aluguel'
   and s.household_id = f.household_id and f.nome ilike 'aluguel%';

-- check-in: qual treino, qual cardio, refeição livre
alter table public.daily_checkins drop constraint daily_checkins_dieta_check;
alter table public.daily_checkins add constraint daily_checkins_dieta_check check (dieta in ('seguiu','parcial','livre','nao'));
alter table public.daily_checkins add column treino_tipo text check (char_length(treino_tipo) between 1 and 40);
alter table public.daily_checkins add column cardio_tipo text check (char_length(cardio_tipo) between 1 and 40);

-- estudos: cronômetro (começar/terminar) e matéria dos dois
alter table public.study_subjects add column compartilhada boolean not null default false;
alter table public.study_sessions alter column minutos drop not null;
alter table public.study_sessions add column inicio timestamptz;
alter table public.study_sessions add constraint study_sessions_tempo check (minutos is not null or inicio is not null);
create unique index study_sessions_uma_aberta on public.study_sessions (user_id) where minutos is null;

drop policy escrever on public.study_subjects;
create policy escrever on public.study_subjects for all to authenticated
  using (household_id = privado.meu_household() and (user_id = auth.uid() or compartilhada))
  with check (household_id = privado.meu_household() and (user_id = auth.uid() or compartilhada));
drop policy escrever on public.study_topics;
create policy escrever on public.study_topics for all to authenticated
  using (household_id = privado.meu_household() and (user_id = auth.uid()
    or exists (select 1 from public.study_subjects s where s.id = materia_id and s.compartilhada)))
  with check (household_id = privado.meu_household() and exists (select 1 from public.study_subjects s
    where s.id = materia_id and s.household_id = privado.meu_household() and (s.user_id = auth.uid() or s.compartilhada)));

-- permissões
revoke execute on function privado.sempre_do_casal(), privado.exigir_responsavel(uuid, uuid), privado.responsavel_padrao(),
  privado.responsavel_padrao_conta(), privado.validar_categoria() from public, anon, authenticated;
revoke execute on function public.definir_responsavel(text, uuid, uuid) from public, anon;
grant execute on function public.definir_responsavel(text, uuid, uuid) to authenticated;
