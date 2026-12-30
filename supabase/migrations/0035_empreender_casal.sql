-- Empreender do casal: os dois veem e editam tudo; cada coisa tem um dono (de quem é o negócio).
-- Clientes, produtos com variações, vendas (acréscimo/desconto) e recebimento que vira entrada em Finanças.

-- dono precisa ser alguém do mesmo espaço
create function privado.dono_do_casal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.dono_id is null then new.dono_id := auth.uid(); end if;
  if not exists (select 1 from public.household_members where user_id = new.dono_id and household_id = new.household_id)
     and not exists (select 1 from privado.modo_teste where user_id = new.dono_id and household_real = new.household_id) then
    raise exception 'Dono precisa ser alguém do casal.';
  end if;
  return new;
end $$;
revoke execute on function privado.dono_do_casal() from public, anon, authenticated;

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  dono_id uuid references public.profiles(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80),
  telefone text check (telefone ~ '^[0-9]{8,13}$'),
  obs text check (char_length(obs) <= 300),
  criado_em timestamptz not null default now()
);

create table public.produtos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  dono_id uuid references public.profiles(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80),
  tipo text not null default 'produto' check (tipo in ('produto', 'servico')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create table public.produto_variacoes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  produto_id uuid not null references public.produtos(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 60),
  valor numeric(14,2) not null check (valor >= 0 and valor < 1000000),
  criado_em timestamptz not null default now()
);

create table public.vendas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  dono_id uuid references public.profiles(id) on delete cascade,
  cliente_id uuid references public.clientes(id) on delete set null,
  dia date not null default (now() at time zone 'America/Sao_Paulo')::date check (dia between '1900-01-01' and '2200-12-31'),
  entrega date check (entrega between '1900-01-01' and '2200-12-31'),
  descricao text check (char_length(descricao) <= 200),
  acrescimo numeric(14,2) not null default 0 check (acrescimo >= 0 and acrescimo < 1000000),
  desconto numeric(14,2) not null default 0 check (desconto >= 0 and desconto < 1000000),
  total numeric(14,2) not null default 0 check (total >= 0 and total < 10000000),
  status text not null default 'lancado' check (status in ('lancado', 'fazendo', 'pronto', 'entregue')),
  entrega_tipo text not null default 'retirada' check (entrega_tipo in ('retirada', 'delivery')),
  taxa_entrega numeric(14,2) not null default 0 check (taxa_entrega >= 0 and taxa_entrega < 100000),
  entrega_paga text not null default 'junto' check (entrega_paga in ('junto', 'motoboy')),
  entregue_em date check (entregue_em between '1900-01-01' and '2200-12-31'),
  recebido_em date check (recebido_em between '1900-01-01' and '2200-12-31'),
  forma text check (forma in ('pix', 'dinheiro', 'cartao', 'transferencia', 'outro')),
  conta_id uuid references public.accounts(id) on delete set null,
  transacao_id uuid references public.transactions(id) on delete set null,
  transacao_taxa uuid references public.transactions(id) on delete set null,
  transacao_motoboy uuid references public.transactions(id) on delete set null,
  conta_motoboy uuid references public.accounts(id) on delete set null,
  criado_em timestamptz not null default now(),
  check (entrega_tipo = 'delivery' or taxa_entrega = 0)
);
create table public.venda_itens (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  venda_id uuid not null references public.vendas(id) on delete cascade,
  produto_id uuid references public.produtos(id) on delete set null,
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  valor numeric(14,2) not null check (valor >= 0 and valor < 1000000),
  qtd int not null default 1 check (qtd between 1 and 999)
);

-- de cada pessoa: onde entram as vendas e onde ficam os gastos do negócio
create table public.negocios (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  dono_id uuid references public.profiles(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 60),
  categoria_entrada uuid references public.categories(id) on delete set null,
  categoria_gasto uuid references public.categories(id) on delete set null,
  categoria_taxa uuid references public.categories(id) on delete set null,
  categoria_motoboy uuid references public.categories(id) on delete set null,
  unique (household_id, dono_id)
);

-- datas e tarefas passam a ser do casal, com dono e cliente
alter table public.empreender_datas add column dono_id uuid references public.profiles(id) on delete cascade,
  add column cliente_id uuid references public.clientes(id) on delete cascade;
alter table public.empreender_tarefas add column dono_id uuid references public.profiles(id) on delete cascade,
  add column cliente_id uuid references public.clientes(id) on delete cascade;
update public.empreender_datas set dono_id = user_id;
update public.empreender_tarefas set dono_id = user_id;
-- cada pessoa já cadastrada vira um cliente (com o mesmo nome, telefone e dono); a data fica ligada a ele
do $$ declare r record; c uuid; begin
  for r in select * from public.empreender_datas where cliente_id is null loop
    select id into c from public.clientes where household_id = r.household_id and dono_id = r.user_id and lower(nome) = lower(r.nome) limit 1;
    if c is null then
      insert into public.clientes (household_id, user_id, dono_id, nome, telefone, obs)
      values (r.household_id, r.user_id, r.user_id, r.nome, r.telefone, r.pedido) returning id into c;
    end if;
    update public.empreender_datas set cliente_id = c where id = r.id;
  end loop;
end $$;

drop policy so_minhas on public.empreender_datas;
drop policy so_minhas on public.empreender_tarefas;
do $$ declare t text; begin
  foreach t in array array['empreender_datas', 'empreender_tarefas', 'clientes', 'produtos', 'produto_variacoes', 'vendas', 'venda_itens', 'negocios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy do_casal on public.%I for all to authenticated using (household_id = privado.meu_household()) with check (household_id = privado.meu_household())', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['empreender_datas', 'empreender_tarefas', 'clientes', 'produtos', 'vendas', 'negocios'] loop
    execute format('create trigger dono_do_casal before insert or update of dono_id on public.%I for each row execute function privado.dono_do_casal()', t);
  end loop;
end $$;
grant insert (nome, tipo, ocasiao, dia, com_ano, repete, telefone, comprou, comprador_nome, comprador_relacao, comprador_telefone, pedido, avisar_dias, falado_ate, dono_id, cliente_id),
      update (nome, tipo, ocasiao, dia, com_ano, repete, telefone, comprou, comprador_nome, comprador_relacao, comprador_telefone, pedido, avisar_dias, falado_ate, dono_id, cliente_id) on public.empreender_datas to authenticated;
grant insert (titulo, dia, feito_em, dono_id, cliente_id), update (titulo, dia, feito_em, dono_id, cliente_id) on public.empreender_tarefas to authenticated;
grant insert (dono_id, nome, telefone, obs), update (dono_id, nome, telefone, obs) on public.clientes to authenticated;
grant insert (dono_id, nome, tipo, ativo), update (dono_id, nome, tipo, ativo) on public.produtos to authenticated;
grant insert (produto_id, nome, valor), update (nome, valor) on public.produto_variacoes to authenticated;
grant insert (dono_id, nome, categoria_entrada, categoria_gasto, categoria_taxa, categoria_motoboy), update (nome, categoria_entrada, categoria_gasto, categoria_taxa, categoria_motoboy) on public.negocios to authenticated;
grant update (status, entregue_em) on public.vendas to authenticated;

-- ninguém troca o autor de uma linha (mesma regra da 0033)
do $$ declare t text; begin
  foreach t in array array['clientes', 'produtos', 'vendas', 'negocios'] loop
    execute format('create trigger travar_autor before insert or update on public.%I for each row execute function privado.travar_autor()', t);
  end loop;
end $$;

-- variação e item só dentro do próprio espaço (produto/venda do mesmo casal)
create function privado.variacao_do_casal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.produtos where id = new.produto_id and household_id = new.household_id) then raise exception 'Produto não encontrado.'; end if;
  return new;
end $$;
create function privado.item_do_casal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.vendas where id = new.venda_id and household_id = new.household_id) then raise exception 'Venda não encontrada.'; end if;
  return new;
end $$;
revoke execute on function privado.variacao_do_casal(), privado.item_do_casal() from public, anon, authenticated;
create trigger mesmo_casal before insert or update on public.produto_variacoes for each row execute function privado.variacao_do_casal();
create trigger mesmo_casal before insert or update on public.venda_itens for each row execute function privado.item_do_casal();

-- tarefa e data só podem apontar para cliente do mesmo casal
create function privado.cliente_do_casal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.cliente_id is not null and not exists (select 1 from public.clientes where id = new.cliente_id and household_id = new.household_id) then raise exception 'Cliente não encontrado.'; end if;
  return new;
end $$;
revoke execute on function privado.cliente_do_casal() from public, anon, authenticated;
create trigger cliente_do_casal before insert or update of cliente_id on public.empreender_datas for each row execute function privado.cliente_do_casal();
create trigger cliente_do_casal before insert or update of cliente_id on public.empreender_tarefas for each row execute function privado.cliente_do_casal();
create trigger cliente_do_casal before insert or update of cliente_id on public.vendas for each row execute function privado.cliente_do_casal();

-- data nova sem cliente: liga ao cliente de mesmo nome do dono, ou cria um
create function privado.data_com_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if new.cliente_id is not null then return new; end if;
  select id into c from public.clientes where household_id = new.household_id and dono_id = coalesce(new.dono_id, new.user_id) and lower(nome) = lower(btrim(new.nome)) limit 1;
  if c is null then
    insert into public.clientes (household_id, user_id, dono_id, nome, telefone) values (new.household_id, new.user_id, coalesce(new.dono_id, new.user_id), btrim(new.nome), new.telefone) returning id into c;
  end if;
  new.cliente_id := c;
  return new;
end $$;
revoke execute on function privado.data_com_cliente() from public, anon, authenticated;
create trigger a_data_com_cliente before insert on public.empreender_datas for each row execute function privado.data_com_cliente();

-- venda inteira de uma vez (itens + acréscimo/desconto); total calculado aqui, nunca pela tela
create function public.salvar_venda(p_venda uuid, p_dono uuid, p_cliente uuid, p_dia date, p_entrega date, p_descricao text,
  p_acrescimo numeric, p_desconto numeric, p_itens jsonb, p_entrega_tipo text default 'retirada', p_taxa numeric default 0, p_entrega_paga text default 'junto') returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid := privado.meu_household(); v uuid := p_venda; soma numeric(14,2); i jsonb;
begin
  if auth.uid() is null or h is null then raise exception 'Sem acesso.'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) not between 1 and 50 then raise exception 'Coloque de 1 a 50 itens.'; end if;
  if coalesce(p_acrescimo, 0) < 0 or coalesce(p_desconto, 0) < 0 then raise exception 'Acréscimo e desconto sem sinal.'; end if;
  if p_cliente is not null and not exists (select 1 from clientes where id = p_cliente and household_id = h) then raise exception 'Cliente não encontrado.'; end if;
  if coalesce(p_entrega_tipo, 'retirada') not in ('retirada', 'delivery') or coalesce(p_entrega_paga, 'junto') not in ('junto', 'motoboy') then raise exception 'Entrega inválida.'; end if;
  if coalesce(p_taxa, 0) < 0 then raise exception 'Taxa de entrega sem sinal.'; end if;
  select coalesce(sum(round((x->>'valor')::numeric, 2) * (x->>'qtd')::int), 0) into soma from jsonb_array_elements(p_itens) x;
  if soma + coalesce(p_acrescimo, 0) - coalesce(p_desconto, 0) < 0 then raise exception 'O desconto passou do valor da venda.'; end if;
  if v is null then
    insert into vendas (household_id, user_id, dono_id, cliente_id, dia, entrega, descricao, acrescimo, desconto, total, entrega_tipo, taxa_entrega, entrega_paga)
    values (h, auth.uid(), coalesce(p_dono, auth.uid()), p_cliente, coalesce(p_dia, (now() at time zone 'America/Sao_Paulo')::date), p_entrega, nullif(btrim(p_descricao), ''),
            coalesce(p_acrescimo, 0), coalesce(p_desconto, 0), soma + coalesce(p_acrescimo, 0) - coalesce(p_desconto, 0),
            coalesce(p_entrega_tipo, 'retirada'), case when p_entrega_tipo = 'delivery' then coalesce(p_taxa, 0) else 0 end, coalesce(p_entrega_paga, 'junto')) returning id into v;
  else
    if not exists (select 1 from vendas where id = v and household_id = h) then raise exception 'Venda não encontrada.'; end if;
    if exists (select 1 from vendas where id = v and recebido_em is not null) then raise exception 'Venda já recebida: desfaça o recebimento antes de mudar.'; end if;
    update vendas set dono_id = coalesce(p_dono, dono_id), cliente_id = p_cliente, dia = coalesce(p_dia, dia), entrega = p_entrega, descricao = nullif(btrim(p_descricao), ''),
      acrescimo = coalesce(p_acrescimo, 0), desconto = coalesce(p_desconto, 0), total = soma + coalesce(p_acrescimo, 0) - coalesce(p_desconto, 0),
      entrega_tipo = coalesce(p_entrega_tipo, 'retirada'), taxa_entrega = case when p_entrega_tipo = 'delivery' then coalesce(p_taxa, 0) else 0 end, entrega_paga = coalesce(p_entrega_paga, 'junto') where id = v;
    delete from venda_itens where venda_id = v;
  end if;
  for i in select * from jsonb_array_elements(p_itens) loop
    insert into venda_itens (household_id, venda_id, produto_id, nome, valor, qtd)
    values (h, v, nullif(i->>'produto_id', '')::uuid, btrim(i->>'nome'), round((i->>'valor')::numeric, 2), (i->>'qtd')::int);
  end loop;
  return v;
end $$;

-- receber: lança a entrada na conta escolhida, na categoria de vendas do dono, e marca a venda
create function public.receber_venda(p_venda uuid, p_conta uuid, p_forma text, p_dia date, p_conta_motoboy uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v vendas; n negocios; t uuid; tx uuid; tm uuid; quem text; d date := coalesce(p_dia, (now() at time zone 'America/Sao_Paulo')::date);
begin
  select * into v from vendas where id = p_venda and household_id = privado.meu_household() for update;
  if v.id is null then raise exception 'Venda não encontrada.'; end if;
  if v.recebido_em is not null then raise exception 'Essa venda já foi recebida.'; end if;
  if v.total <= 0 then raise exception 'Venda sem valor.'; end if;
  if p_forma is null or p_forma not in ('pix', 'dinheiro', 'cartao', 'transferencia', 'outro') then raise exception 'Forma de pagamento inválida.'; end if;
  select * into n from negocios where household_id = v.household_id and dono_id = v.dono_id;
  if n.categoria_entrada is null then raise exception 'Escolha em Empreender › Negócio em que categoria as vendas entram.'; end if;
  select nome into quem from clientes where id = v.cliente_id;
  quem := coalesce(' – ' || quem, '');
  t := public.lancar_por(v.dono_id, p_conta, 'entrada', v.total, d, left('Venda' || quem || coalesce(' – ' || v.descricao, ''), 120), n.categoria_entrada);
  -- delivery pago junto: entra a taxa com o produto e sai o mesmo valor para o motoboy (o saldo fica só com o produto)
  if v.entrega_tipo = 'delivery' and v.entrega_paga = 'junto' and v.taxa_entrega > 0 then
    if coalesce(n.categoria_motoboy, n.categoria_gasto) is null then raise exception 'Escolha em Empreender › Negócio a categoria do motoboy.'; end if;
    tx := public.lancar_por(v.dono_id, p_conta, 'entrada', v.taxa_entrega, d, left('Taxa de entrega' || quem, 120), coalesce(n.categoria_taxa, n.categoria_entrada));
    tm := public.lancar_por(v.dono_id, coalesce(p_conta_motoboy, p_conta), 'saida', v.taxa_entrega, d, left('Motoboy' || quem, 120), coalesce(n.categoria_motoboy, n.categoria_gasto));
  end if;
  update vendas set transacao_id = t, transacao_taxa = tx, transacao_motoboy = tm, conta_id = p_conta, conta_motoboy = case when tm is not null then coalesce(p_conta_motoboy, p_conta) end,
    forma = p_forma, recebido_em = d where id = p_venda;
  return t;
end $$;

-- desfazer o recebimento: estorna a entrada e a venda volta a "a receber"
create function public.desfazer_recebimento(p_venda uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v vendas;
begin
  select * into v from vendas where id = p_venda and household_id = privado.meu_household() for update;
  if v.id is null then raise exception 'Venda não encontrada.'; end if;
  if v.recebido_em is null then raise exception 'Essa venda ainda não foi recebida.'; end if;
  if v.transacao_id is not null and exists (select 1 from transactions where id = v.transacao_id and estornado_em is null) then perform public.estornar(v.transacao_id); end if;
  if v.transacao_taxa is not null and exists (select 1 from transactions where id = v.transacao_taxa and estornado_em is null) then perform public.estornar(v.transacao_taxa); end if;
  if v.transacao_motoboy is not null and exists (select 1 from transactions where id = v.transacao_motoboy and estornado_em is null) then perform public.estornar(v.transacao_motoboy); end if;
  update vendas set transacao_id = null, transacao_taxa = null, transacao_motoboy = null, conta_id = null, conta_motoboy = null, forma = null, recebido_em = null where id = p_venda;
end $$;

-- venda recebida não some: desfaça o recebimento antes de apagar
create function privado.venda_recebida_fica() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.recebido_em is not null then raise exception 'Venda já recebida: desfaça o recebimento antes de apagar.'; end if;
  return old;
end $$;
revoke execute on function privado.venda_recebida_fica() from public, anon, authenticated;
create trigger venda_recebida_fica before delete on public.vendas for each row execute function privado.venda_recebida_fica();

revoke execute on function public.salvar_venda(uuid, uuid, uuid, date, date, text, numeric, numeric, jsonb, text, numeric, text), public.receber_venda(uuid, uuid, text, date, uuid), public.desfazer_recebimento(uuid) from public, anon;
grant execute on function public.salvar_venda(uuid, uuid, uuid, date, date, text, numeric, numeric, jsonb, text, numeric, text), public.receber_venda(uuid, uuid, text, date, uuid), public.desfazer_recebimento(uuid) to authenticated;

create index clientes_casal on public.clientes (household_id);
create index vendas_casal on public.vendas (household_id, dia);
create index venda_itens_venda on public.venda_itens (venda_id);
create index variacoes_produto on public.produto_variacoes (produto_id);
