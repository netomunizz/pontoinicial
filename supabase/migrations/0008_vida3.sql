-- 0008 Vida 3: atalho Aluguel, catálogo de exercícios (os dois editam),
-- evolução de cargas, editar lançamento e editar compra parcelada.

-- atalhos: Aluguel – Moradia
create or replace function privado.semear_favoritos(h uuid) returns void
language sql security definer set search_path = public as $$
  insert into favoritos (household_id, user_id, nome, tipo, categoria_id, ordem)
  select h, null, f.nome, f.tipo, (select id from categories c where c.household_id = h and c.nome = f.cat and c.tipo = case f.tipo when 'entrada' then 'receita' else 'despesa' end), f.ordem
  from (values
    ('Salário','entrada','Salário',1), ('Dinheiro – outros','entrada','Outros',2),
    ('Internet – FBNet','saida','Internet',3), ('Água – Embasa','saida','Água',4), ('Luz – Coelba','saida','Luz',5),
    ('Seguro veicular – Protege','saida','Seguros',6), ('Aluguel – Moradia','saida','Moradia',7)
  ) f(nome, tipo, cat, ordem)
  where not exists (select 1 from favoritos x where x.household_id = h and x.nome = f.nome)
$$;
select privado.semear_favoritos(id) from public.households;

-- catálogo de exercícios (do casal: os dois cadastram e editam)
create table public.exercicios (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid default auth.uid() references public.profiles(id),
  nome text not null check (char_length(trim(nome)) between 1 and 60),
  grupo text not null default 'Outros' check (grupo in ('Peito','Costas','Ombros','Bíceps','Tríceps','Pernas','Glúteos','Abdômen','Cardio','Outros')),
  criado_em timestamptz not null default now(),
  unique (household_id, nome)
);

create or replace function privado.semear_exercicios(h uuid) returns void
language sql security definer set search_path = public as $$
  insert into exercicios (household_id, user_id, nome, grupo)
  select h, null, e.nome, e.grupo from (values
    ('Supino reto','Peito'), ('Supino inclinado','Peito'), ('Crucifixo','Peito'), ('Voador (peck deck)','Peito'),
    ('Puxada frontal','Costas'), ('Remada baixa','Costas'), ('Remada curvada','Costas'), ('Barra fixa','Costas'),
    ('Elevação lateral','Ombros'), ('Desenvolvimento','Ombros'), ('Elevação frontal','Ombros'),
    ('Rosca direta','Bíceps'), ('Rosca alternada','Bíceps'), ('Rosca martelo','Bíceps'),
    ('Tríceps pulley','Tríceps'), ('Tríceps testa','Tríceps'), ('Tríceps francês','Tríceps'),
    ('Leg press','Pernas'), ('Agachamento livre','Pernas'), ('Cadeira extensora','Pernas'), ('Mesa flexora','Pernas'),
    ('Stiff','Pernas'), ('Afundo','Pernas'), ('Panturrilha','Pernas'),
    ('Elevação pélvica','Glúteos'), ('Cadeira abdutora','Glúteos'),
    ('Abdominal','Abdômen'), ('Prancha','Abdômen'),
    ('Esteira','Cardio'), ('Bicicleta','Cardio')
  ) e(nome, grupo)
  on conflict (household_id, nome) do nothing
$$;
select privado.semear_exercicios(id) from public.households;

create or replace function public.criar_household(p_nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  if exists (select 1 from household_members where user_id = auth.uid()) then raise exception 'você já faz parte de um grupo'; end if;
  insert into households (nome) values (trim(p_nome)) returning id into h;
  insert into household_members (household_id, user_id, papel) values (h, auth.uid(), 'admin');
  perform privado.semear_categorias(h);
  perform privado.semear_favoritos(h);
  perform privado.semear_exercicios(h);
  return h;
end $$;

alter table public.workout_exercises add column exercicio_id uuid references public.exercicios(id) on delete set null;

-- cargas: quanto pegou em cada exercício, por dia (histórico pelo nome)
create table public.exercise_loads (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default privado.meu_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id),
  nome text not null check (char_length(trim(nome)) between 1 and 60),
  dia date not null,
  carga_kg numeric(6,2) not null check (carga_kg >= 0 and carga_kg <= 1000),
  repeticoes smallint check (repeticoes between 1 and 100),
  criado_em timestamptz not null default now(),
  unique (user_id, nome, dia)
);
create index exercise_loads_user_nome on public.exercise_loads (user_id, nome, dia desc);

create trigger auditar after insert or update or delete on public.exercicios for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.exercise_loads for each row execute function privado.auditar();

alter table public.exercicios enable row level security;
alter table public.exercise_loads enable row level security;
create policy ver on public.exercicios for select to authenticated using (household_id = privado.meu_household());
create policy escrever on public.exercicios for all to authenticated
  using (household_id = privado.meu_household()) with check (household_id = privado.meu_household());
create policy ver on public.exercise_loads for select to authenticated using (household_id = privado.meu_household());
create policy escrever on public.exercise_loads for all to authenticated
  using (user_id = auth.uid() and household_id = privado.meu_household())
  with check (user_id = auth.uid() and household_id = privado.meu_household());

revoke all on public.exercicios, public.exercise_loads from anon;
grant select, insert, update, delete on public.exercicios, public.exercise_loads to authenticated;
revoke execute on function privado.semear_exercicios(uuid) from public, anon, authenticated;

-- editar lançamento (entrada/saída)
create or replace function public.editar_lancamento(p_transacao uuid, p_valor numeric, p_dia date,
  p_descricao text, p_categoria uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare tr transactions;
begin
  select * into tr from transactions where id = p_transacao and household_id = privado.meu_household() for update;
  if tr.id is null then raise exception 'lançamento não encontrado'; end if;
  if tr.user_id <> auth.uid() then raise exception 'só quem lançou pode editar'; end if;
  if tr.estornado_em is not null then raise exception 'lançamento desfeito não pode ser editado'; end if;
  if tr.tipo not in ('entrada','saida') then raise exception 'só entradas e saídas podem ser editadas: desfaça e lance de novo'; end if;
  if exists (select 1 from bills where transacao_id = tr.id and status = 'paga') then
    raise exception 'esse lançamento é o pagamento de uma conta: desfaça o pagamento em Contas a pagar'; end if;
  if exists (select 1 from shared_expenses where transacao_id = tr.id and estornado_em is null) then
    raise exception 'é uma despesa da casa: desfaça na Divisão do casal'; end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then raise exception 'valor inválido'; end if;
  if p_dia is null then raise exception 'data inválida'; end if;
  if nullif(trim(p_descricao), '') is null then raise exception 'informe a descrição'; end if;
  perform privado.exigir_categoria(p_categoria, case tr.tipo when 'entrada' then 'receita' else 'despesa' end);
  update transactions
     set valor = case tr.tipo when 'entrada' then p_valor else -p_valor end,
         dia = p_dia, descricao = trim(p_descricao), categoria_id = p_categoria
   where id = tr.id;
end $$;

-- editar compra no cartão (refaz as parcelas em todos os meses)
create or replace function public.editar_compra(p_compra uuid, p_descricao text, p_valor numeric, p_parcelas int,
  p_dia date, p_categoria uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare cp card_purchases; c credit_cards; base numeric(14,2); resto numeric(14,2); comp date; i int;
begin
  select * into cp from card_purchases where id = p_compra and household_id = privado.meu_household() for update;
  if cp.id is null then raise exception 'compra não encontrada'; end if;
  if cp.user_id <> auth.uid() then raise exception 'só quem lançou pode editar'; end if;
  if cp.estornado_em is not null then raise exception 'compra desfeita não pode ser editada'; end if;
  if exists (select 1 from shared_expenses where compra_id = cp.id and estornado_em is null) then
    raise exception 'é uma despesa da casa: desfaça na Divisão do casal'; end if;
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

revoke execute on function public.editar_lancamento(uuid, numeric, date, text, uuid), public.editar_compra(uuid, text, numeric, int, date, uuid) from public, anon;
grant execute on function public.editar_lancamento(uuid, numeric, date, text, uuid), public.editar_compra(uuid, text, numeric, int, date, uuid) to authenticated;
