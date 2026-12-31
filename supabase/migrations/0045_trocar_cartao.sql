-- editar compra podendo trocar o cartão: desfaz no cartão antigo e lança no novo, tudo junto
create function public.editar_compra_cartao(p_pessoa uuid, p_compra uuid, p_cartao uuid, p_descricao text, p_valor numeric, p_parcelas int, p_dia date, p_categoria uuid default null) returns uuid
language plpgsql security invoker set search_path = public as $$
declare cp card_purchases; t uuid;
begin
  select * into cp from card_purchases where id = p_compra and household_id = privado.meu_household() and estornado_em is null;
  if cp.id is null then raise exception 'compra não encontrada'; end if;
  if p_cartao is null or p_cartao = cp.cartao_id then
    perform public.editar_compra_por(p_pessoa, p_compra, p_descricao, p_valor, p_parcelas, p_dia, p_categoria);
    return p_compra;
  end if;
  if cp.divisao_id is not null then raise exception 'Compra dividida: apague e lance de novo no outro cartão.'; end if;
  perform public.estornar_compra(p_compra);
  t := public.comprar_por(coalesce(p_pessoa, cp.responsavel_id, cp.user_id), p_cartao, p_descricao, p_valor, p_parcelas, p_dia, p_categoria);
  return t;
end $$;
revoke execute on function public.editar_compra_cartao(uuid, uuid, uuid, text, numeric, int, date, uuid) from public, anon;
grant execute on function public.editar_compra_cartao(uuid, uuid, uuid, text, numeric, int, date, uuid) to authenticated;
