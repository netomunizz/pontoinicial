-- 0010 Vida 5: categorias refeitas do jeito do casal, fichas de treino
-- (Ficha 1 > Peito e Tríceps...) e a ficha usada no check-in.

-- categorias: grupos e subcategorias
-- Renomeia o que já existia (mantém o histórico), cria o que falta e esconde (ativa=false)
-- o resto. Nada é apagado: lançamentos antigos continuam com a categoria antiga.
-- a árvore desejada (grupo, subcategoria; subcategoria nula = só o grupo)
create or replace function privado.arvore_categorias() returns table (tipo text, grupo text, nome text)
language sql immutable set search_path = public as $$
  values
    ('receita','Dinheiro','Salário'), ('receita','Dinheiro','Hora extra'), ('receita','Dinheiro','Dinheiro – Outros'),
    ('receita','Dinheiro','Vendas Confeitaria'), ('receita','Dinheiro','Serviços'),
    ('despesa','Moradia e Higiene','Aluguel'), ('despesa','Moradia e Higiene','Água – Embasa'), ('despesa','Moradia e Higiene','Luz – Coelba'),
    ('despesa','Moradia e Higiene','Internet – FBNet'), ('despesa','Moradia e Higiene','Gás'), ('despesa','Moradia e Higiene','Feira alimentação'),
    ('despesa','Moradia e Higiene','Produtos de higiene'),
    ('despesa','Lazer','Almoço'), ('despesa','Lazer','Janta'), ('despesa','Lazer','Delivery'), ('despesa','Lazer','Viagem'),
    ('despesa','Assinaturas','YouTube Music'), ('despesa','Assinaturas','Globoplay'), ('despesa','Assinaturas','Prime Video'),
    ('despesa','Veículo','Gasolina'), ('despesa','Veículo','Revisão'), ('despesa','Veículo','Pneus'), ('despesa','Veículo','Seguro veicular'),
    ('despesa','Investimento','Curso'),
    ('despesa','Corpo e saúde','Exames e consultas'), ('despesa','Corpo e saúde','Academia'),
    ('receita','Empréstimo', null), ('despesa','Dívidas', null), ('despesa','Outros', null)
$$;

create or replace function privado.semear_categorias(h uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record; g uuid; c uuid;
begin
  -- 1) nomes antigos -> nomes novos (só se o novo ainda não existir)
  for r in select * from (values
    ('despesa','Moradia','Moradia e Higiene', true), ('despesa','Saúde','Corpo e saúde', true),
    ('despesa','Educação','Investimento', true), ('despesa','Transporte','Veículo', true),
    ('despesa','Água','Água – Embasa', false), ('despesa','Luz','Luz – Coelba', false),
    ('despesa','Internet','Internet – FBNet', false), ('despesa','Feira','Feira alimentação', false),
    ('despesa','Combustível','Gasolina', false), ('despesa','Manutenção do veículo','Revisão', false),
    ('despesa','Consultas e exames','Exames e consultas', false), ('despesa','Cursos','Curso', false),
    ('despesa','Viagens','Viagem', false), ('despesa','Streaming','YouTube Music', false),
    ('receita','Outros','Dinheiro – Outros', false)
  ) v(tipo, de, para, grupo) loop
    update categories set nome = r.para
     where household_id = h and tipo = r.tipo and nome = r.de and (not r.grupo or pai_id is null)
       and not exists (select 1 from categories x where x.household_id = h and x.tipo = r.tipo and x.nome = r.para);
  end loop;

  for r in select distinct tipo, grupo from privado.arvore_categorias() loop
    insert into categories (household_id, tipo, nome) values (h, r.tipo, r.grupo) on conflict do nothing;
    update categories set pai_id = null, ativa = true where household_id = h and tipo = r.tipo and nome = r.grupo;
  end loop;

  for r in select * from privado.arvore_categorias() where nome is not null loop
    select id into g from categories where household_id = h and tipo = r.tipo and nome = r.grupo;
    select id into c from categories where household_id = h and tipo = r.tipo and nome = r.nome;
    if c is null then
      insert into categories (household_id, tipo, nome, pai_id) values (h, r.tipo, r.nome, g);
    else
      -- se era um grupo com filhos, os filhos viram grupos soltos (e serão escondidos abaixo)
      update categories set pai_id = null where pai_id = c;
      update categories set pai_id = g, ativa = true where id = c;
    end if;
  end loop;

  -- 3) o resto fica escondido (pode ser reativado em Cadastros)
  update categories k set ativa = false
   where k.household_id = h
     and not exists (select 1 from privado.arvore_categorias() a where a.tipo = k.tipo and (a.nome = k.nome or (a.nome is null and a.grupo = k.nome) or a.grupo = k.nome));
end $$;

create or replace function privado.semear_favoritos(h uuid) returns void
language sql security definer set search_path = public as $$
  insert into favoritos (household_id, user_id, nome, tipo, categoria_id, ordem)
  select h, null, f.nome, f.tipo, (select id from categories c where c.household_id = h and c.nome = f.cat and c.tipo = case f.tipo when 'entrada' then 'receita' else 'despesa' end), f.ordem
  from (values
    ('Salário','entrada','Salário',1), ('Hora extra','entrada','Hora extra',2), ('Dinheiro – outros','entrada','Dinheiro – Outros',3),
    ('Internet – FBNet','saida','Internet – FBNet',4), ('Água – Embasa','saida','Água – Embasa',5), ('Luz – Coelba','saida','Luz – Coelba',6),
    ('Seguro veicular – Protege','saida','Seguro veicular',7), ('Aluguel – Moradia','saida','Aluguel',8),
    ('YouTube Music','saida','YouTube Music',9), ('Globoplay','saida','Globoplay',10), ('Prime Video','saida','Prime Video',11)
  ) f(nome, tipo, cat, ordem)
  where not exists (select 1 from favoritos x where x.household_id = h and x.nome = f.nome)
$$;

select privado.semear_categorias(id) from public.households;
select privado.semear_favoritos(id) from public.households;

-- atalhos antigos apontam para as subcategorias novas
update public.favoritos f set categoria_id = c.id
  from public.categories c
 where c.household_id = f.household_id and c.tipo = case f.tipo when 'entrada' then 'receita' else 'despesa' end
   and c.nome = case f.nome
     when 'Salário' then 'Salário' when 'Dinheiro – outros' then 'Dinheiro – Outros'
     when 'Internet – FBNet' then 'Internet – FBNet' when 'Água – Embasa' then 'Água – Embasa' when 'Luz – Coelba' then 'Luz – Coelba'
     when 'Seguro veicular – Protege' then 'Seguro veicular' when 'Aluguel – Moradia' then 'Aluguel' end;

-- fichas de treino: Ficha 1 > Peito e Tríceps, Costas e Bíceps...
create table public.fichas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  nome text not null check (char_length(trim(nome)) between 1 and 40),
  ativa boolean not null default true,
  criado_em timestamptz not null default now()
);
-- só uma ficha em uso por pessoa
create unique index fichas_uma_ativa on public.fichas (user_id) where ativa;

create table public.ficha_treinos (
  id uuid primary key default gen_random_uuid(),
  ficha_id uuid not null references public.fichas(id) on delete cascade,
  nome text not null check (char_length(trim(nome)) between 1 and 40),
  ordem smallint not null default 0 check (ordem between 0 and 100),
  criado_em timestamptz not null default now(),
  unique (ficha_id, nome)
);

create trigger auditar after insert or update or delete on public.fichas for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.ficha_treinos for each row execute function privado.auditar();

alter table public.fichas enable row level security;
alter table public.ficha_treinos enable row level security;
create policy ver on public.fichas for select to authenticated using (household_id = privado.meu_household());
create policy escrever on public.fichas for all to authenticated
  using (user_id = auth.uid() and household_id = privado.meu_household())
  with check (user_id = auth.uid() and household_id = privado.meu_household());
create policy ver on public.ficha_treinos for select to authenticated
  using (exists (select 1 from public.fichas f where f.id = ficha_id and f.household_id = privado.meu_household()));
create policy escrever on public.ficha_treinos for all to authenticated
  using (exists (select 1 from public.fichas f where f.id = ficha_id and f.user_id = auth.uid() and f.household_id = privado.meu_household()))
  with check (exists (select 1 from public.fichas f where f.id = ficha_id and f.user_id = auth.uid() and f.household_id = privado.meu_household()));

revoke all on public.fichas, public.ficha_treinos from anon;
revoke execute on function privado.arvore_categorias(), privado.semear_categorias(uuid), privado.semear_favoritos(uuid) from public, anon, authenticated;
revoke truncate, references, trigger on public.fichas, public.ficha_treinos from authenticated;
grant select, insert, update, delete on public.fichas, public.ficha_treinos to authenticated;

-- quem já usa o app ganha a Ficha 1 com os 4 treinos de hoje
with novas as (
  insert into public.fichas (household_id, user_id, nome)
  select m.household_id, m.user_id, 'Ficha 1' from public.household_members m
   where not exists (select 1 from public.fichas f where f.user_id = m.user_id)
  returning id
)
insert into public.ficha_treinos (ficha_id, nome, ordem)
select n.id, t.nome, t.ordem from novas n
cross join (values ('Peito e Tríceps',1),('Costas e Bíceps',2),('Glúteos',3),('Perna completa',4)) t(nome, ordem);

-- check-in guarda de qual ficha era o treino (relatórios continuam certos quando a ficha muda)
alter table public.daily_checkins add column ficha text check (char_length(ficha) between 1 and 40);

-- contas de valor variável (água, luz): o valor é confirmado na hora de pagar
alter table public.recurring_expenses add column variavel boolean not null default false;
alter table public.bills add column variavel boolean not null default false;

drop function public.criar_recorrencia(text, numeric, int, date, text, uuid, date, boolean);
create function public.criar_recorrencia(p_descricao text, p_valor numeric, p_dia_venc int,
  p_inicio date, p_frequencia text default 'mensal', p_categoria uuid default null, p_fim date default null,
  p_casal boolean default true, p_variavel boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare id_ uuid;
begin
  if privado.meu_household() is null then raise exception 'sem grupo'; end if;
  perform privado.exigir_categoria(p_categoria, 'despesa');
  insert into recurring_expenses (household_id, user_id, descricao, valor, categoria_id, dia_vencimento, frequencia, inicio, fim, compartilhada, variavel)
  values (privado.meu_household(), auth.uid(), trim(p_descricao), p_valor, p_categoria, p_dia_venc, p_frequencia, p_inicio, p_fim, true, coalesce(p_variavel, false))
  returning id into id_;
  return id_;
end $$;

create or replace function public.gerar_contas(p_ate date) returns integer
language plpgsql security definer set search_path = public as $$
declare r recurring_expenses; m date; venc date; n integer := 0; passo interval;
begin
  if p_ate > current_date + interval '400 days' then raise exception 'período longo demais'; end if;
  for r in select * from recurring_expenses where household_id = privado.meu_household() and ativa loop
    passo := case r.frequencia when 'anual' then interval '1 year' else interval '1 month' end;
    m := date_trunc('month', r.inicio)::date;
    while m <= p_ate loop
      venc := least(m + (r.dia_vencimento - 1), (date_trunc('month', m) + interval '1 month - 1 day')::date);
      if venc >= r.inicio and venc <= p_ate and (r.fim is null or venc <= r.fim) then
        insert into bills (household_id, user_id, descricao, valor, vencimento, categoria_id, recorrencia_id, compartilhada, variavel)
        values (r.household_id, r.user_id, r.descricao, r.valor, venc, r.categoria_id, r.id, r.compartilhada, r.variavel)
        on conflict (recorrencia_id, vencimento) do nothing;
        if found then n := n + 1; end if;
      end if;
      m := (m + passo)::date;
    end loop;
  end loop;
  return n;
end $$;

-- corrige o valor de uma conta ainda pendente (a de luz deste mês veio 187,30)
create function public.ajustar_valor_conta(p_bill uuid, p_valor numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_valor is null or p_valor <= 0 then raise exception 'valor inválido'; end if;
  update bills set valor = p_valor, variavel = false
   where id = p_bill and household_id = privado.meu_household() and status = 'pendente';
  if not found then raise exception 'só contas pendentes podem ter o valor corrigido'; end if;
end $$;

revoke execute on function public.criar_recorrencia(text, numeric, int, date, text, uuid, date, boolean, boolean),
  public.gerar_contas(date), public.ajustar_valor_conta(uuid, numeric) from public, anon;
grant execute on function public.criar_recorrencia(text, numeric, int, date, text, uuid, date, boolean, boolean),
  public.gerar_contas(date), public.ajustar_valor_conta(uuid, numeric) to authenticated;
