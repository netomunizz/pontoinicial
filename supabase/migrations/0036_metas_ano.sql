-- Metas: avulsa (contagem) ou mensal (marcar cada mês do ano) e encerrar o ano.
alter table public.metas
  add column tipo text not null default 'avulsa' check (tipo in ('avulsa', 'mensal')),
  add column meses integer not null default 0 check (meses between 0 and 4095),
  add column ano smallint check (ano between 1900 and 2200),
  add column encerrada_em timestamptz;

-- mensal: o progresso é a quantidade de meses marcados
alter table public.metas add constraint mensal_ate_12 check (tipo = 'avulsa' or alvo between 1 and 12);

update public.metas set ano = extract(year from coalesce(prazo, (criado_em at time zone 'America/Sao_Paulo')::date))::smallint where ano is null;

create index metas_ano on public.metas (user_id, ano);
