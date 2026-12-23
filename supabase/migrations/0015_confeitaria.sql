-- 0015 Grupo Confeitaria (os bolos): gastos com insumos, topo de bolo, embalagens,
-- decoração e utensílios. A venda dos bolos continua em Dinheiro › Vendas Confeitaria.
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
    ('despesa','Confeitaria','Insumos'), ('despesa','Confeitaria','Topo de bolo'), ('despesa','Confeitaria','Embalagens'),
    ('despesa','Confeitaria','Decoração'), ('despesa','Confeitaria','Utensílios e formas'),
    ('receita','Empréstimo', null), ('despesa','Dívidas', null), ('despesa','Outros', null)
$$;

select privado.semear_categorias(id) from public.households;
