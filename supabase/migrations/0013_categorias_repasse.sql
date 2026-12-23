-- 0013 Repasse das categorias escondidas: as úteis voltam encaixadas no grupo certo,
-- as que sobraram são apagadas (o que as usava passa para a equivalente nova).
-- árvore final (volta: Lanche, Farmácia, IPVA e licenciamento, Compras › Roupas/Presentes/Eletrônicos, Dinheiro › Rendimentos)
create or replace function privado.arvore_categorias() returns table (tipo text, grupo text, nome text)
language sql immutable set search_path = public as $$
  values
    ('receita','Dinheiro','Salário'), ('receita','Dinheiro','Hora extra'), ('receita','Dinheiro','Dinheiro – Outros'),
    ('receita','Dinheiro','Vendas Confeitaria'), ('receita','Dinheiro','Serviços'), ('receita','Dinheiro','Rendimentos'),
    ('despesa','Moradia e Higiene','Aluguel'), ('despesa','Moradia e Higiene','Água – Embasa'), ('despesa','Moradia e Higiene','Luz – Coelba'),
    ('despesa','Moradia e Higiene','Internet – FBNet'), ('despesa','Moradia e Higiene','Gás'), ('despesa','Moradia e Higiene','Feira alimentação'),
    ('despesa','Moradia e Higiene','Produtos de higiene'),
    ('despesa','Lazer','Almoço'), ('despesa','Lazer','Janta'), ('despesa','Lazer','Lanche'), ('despesa','Lazer','Delivery'), ('despesa','Lazer','Viagem'),
    ('despesa','Assinaturas','YouTube Music'), ('despesa','Assinaturas','Globoplay'), ('despesa','Assinaturas','Prime Video'),
    ('despesa','Veículo','Gasolina'), ('despesa','Veículo','Revisão'), ('despesa','Veículo','Pneus'), ('despesa','Veículo','Seguro veicular'), ('despesa','Veículo','IPVA e licenciamento'),
    ('despesa','Investimento','Curso'),
    ('despesa','Corpo e saúde','Exames e consultas'), ('despesa','Corpo e saúde','Academia'), ('despesa','Corpo e saúde','Farmácia'),
    ('despesa','Compras','Roupas'), ('despesa','Compras','Presentes'), ('despesa','Compras','Eletrônicos'),
    ('receita','Empréstimo', null), ('despesa','Dívidas', null), ('despesa','Outros', null)
$$;

-- "Investimentos" (receita) vira "Rendimentos"
update public.categories c set nome = 'Rendimentos'
 where tipo = 'receita' and nome = 'Investimentos'
   and not exists (select 1 from public.categories x where x.household_id = c.household_id and x.tipo = 'receita' and x.nome = 'Rendimentos');

select privado.semear_categorias(id) from public.households;

-- o que usava uma categoria escondida passa para a equivalente (ou para o grupo, ou "Outros")
create temp table _troca on commit drop as
with de_para(tipo, de, para) as (values
  ('despesa','Mercado','Feira alimentação'), ('despesa','Restaurante','Almoço'), ('despesa','Alimentação','Feira alimentação'),
  ('despesa','Celular','Assinaturas'), ('despesa','Casa e decoração','Moradia e Higiene'), ('despesa','Plano de saúde','Corpo e saúde'),
  ('despesa','Livros','Curso'), ('despesa','Passeios','Lazer'), ('despesa','Condomínio','Moradia e Higiene'),
  ('despesa','Manutenção da casa','Moradia e Higiene'), ('despesa','Estacionamento','Veículo'), ('despesa','Uber e táxi','Veículo'),
  ('despesa','Streaming','Assinaturas'), ('despesa','Lanche','Lanche'),
  ('receita','Renda extra','Serviços'), ('receita','Investimentos','Rendimentos')
)
select v.id as velho,
       coalesce(
         (select n.id from public.categories n join de_para d on d.tipo = v.tipo and d.de = v.nome
           where n.household_id = v.household_id and n.tipo = v.tipo and n.nome = d.para and n.ativa),
         (select g.id from public.categories g where g.id = v.pai_id and g.ativa),
         (select n.id from public.categories n where n.household_id = v.household_id and n.tipo = v.tipo and n.ativa
             and n.nome = case v.tipo when 'despesa' then 'Outros' else 'Dinheiro – Outros' end)) as novo
  from public.categories v where not v.ativa;

update public.transactions t set categoria_id = x.novo from _troca x where t.categoria_id = x.velho and x.novo is not null;
update public.card_purchases t set categoria_id = x.novo from _troca x where t.categoria_id = x.velho and x.novo is not null;
update public.bills t set categoria_id = x.novo from _troca x where t.categoria_id = x.velho and x.novo is not null;
update public.recurring_expenses t set categoria_id = x.novo from _troca x where t.categoria_id = x.velho and x.novo is not null;
update public.favoritos t set categoria_id = x.novo from _troca x where t.categoria_id = x.velho and x.novo is not null;
update public.shared_expenses t set categoria_id = x.novo from _troca x where t.categoria_id = x.velho and x.novo is not null;

-- apaga as escondidas que ninguém usa mais (primeiro as subcategorias, depois os grupos vazios)
create or replace function privado.categoria_em_uso(c uuid) returns boolean
language sql stable set search_path = public as $$
  select exists (select 1 from transactions where categoria_id = c) or exists (select 1 from card_purchases where categoria_id = c)
      or exists (select 1 from bills where categoria_id = c) or exists (select 1 from recurring_expenses where categoria_id = c)
      or exists (select 1 from favoritos where categoria_id = c) or exists (select 1 from shared_expenses where categoria_id = c)
      or exists (select 1 from categories where pai_id = c)
$$;
revoke execute on function privado.categoria_em_uso(uuid) from public, anon, authenticated;
delete from public.categories c where not c.ativa and c.pai_id is not null and not privado.categoria_em_uso(c.id);
delete from public.categories c where not c.ativa and not privado.categoria_em_uso(c.id);
