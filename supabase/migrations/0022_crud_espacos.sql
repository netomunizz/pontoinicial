-- Revisão do CRUD: regras "uma por pessoa" passam a valer por espaço (casal real x modo teste)
-- e os atalhos do casal podem ser editados/apagados pelos dois.
drop index public.fichas_uma_ativa;
create unique index fichas_uma_ativa on public.fichas (household_id, user_id) where ativa;
drop index public.study_sessions_uma_aberta;
create unique index study_sessions_uma_aberta on public.study_sessions (household_id, user_id) where minutos is null;

drop policy escrever on public.favoritos;
create policy escrever on public.favoritos for all to authenticated
  using (household_id = privado.meu_household())
  with check (household_id = privado.meu_household());
