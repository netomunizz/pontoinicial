-- Produto de valor livre (ex.: "Outros"): no pedido pergunta o que é e quanto custa.
alter table public.produtos add column valor_livre boolean not null default false;
grant insert (valor_livre), update (valor_livre) on public.produtos to authenticated;
