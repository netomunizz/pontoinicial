-- 0005 Permissões explícitas. Projetos novos do Supabase não dão mais
-- acesso automático às tabelas: liberamos SÓ o necessário ao usuário logado.
-- anon continua sem nada. A RLS continua filtrando cada linha.
grant usage on schema public to authenticated;

-- leitura (RLS limita ao próprio casal)
grant select on public.households, public.profiles, public.household_members, public.audit_logs,
  public.daily_checkins, public.water_logs, public.categories, public.accounts, public.transactions,
  public.recurring_expenses, public.bills, public.credit_cards, public.card_purchases, public.installments,
  public.card_payments, public.shared_expenses, public.shared_expense_shares, public.settlements,
  public.saldos, public.faturas, public.limites, public.saldo_casal
  to authenticated;

-- escrita direta só onde o app precisa (o resto é por funções)
grant insert, update, delete on public.daily_checkins to authenticated;
grant insert, delete on public.water_logs to authenticated;
grant update (nome, meta_agua_ml) on public.profiles to authenticated;
grant insert on public.categories, public.accounts, public.credit_cards to authenticated;
grant update (nome, ativa) on public.categories to authenticated;
grant update (nome, instituicao, tipo, ativa) on public.accounts to authenticated;
grant update (nome, instituicao, limite, dia_fechamento, dia_vencimento, ativo) on public.credit_cards to authenticated;
