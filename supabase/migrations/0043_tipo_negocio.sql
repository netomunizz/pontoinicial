-- negócio de produtos (com entrega) ou de serviços (sem entrega)
alter table public.negocios add column tipo text not null default 'produtos' check (tipo in ('produtos', 'servicos'));
grant insert (tipo), update (tipo) on public.negocios to authenticated;
