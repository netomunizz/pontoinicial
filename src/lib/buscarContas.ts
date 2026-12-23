import { supabase } from './supabase';
import type { ContaPagar } from './financas';

export const CAMPOS_CONTA = 'id,user_id,responsavel_id,pago_por,descricao,valor,vencimento,status,categoria_id,compartilhada,pago_sem_conta,variavel,cobranca_de,parcela,parcelas';

/** Saídas que são pagamento de conta: transação → conta */
export async function buscarLigadas(): Promise<{ ligadas: Map<string, string>; error: unknown }> {
  const { data, error } = await supabase.from('bills').select('id,transacao_id').eq('status', 'paga').not('transacao_id', 'is', null).order('pago_em', { ascending: false }).limit(1000);
  return { ligadas: new Map((data ?? []).map((b) => [b.transacao_id as string, b.id as string])), error };
}

/** Contas que vencem no período e as saídas que pagaram contas. */
export async function buscarContas(de: string, ate: string): Promise<{ contas: ContaPagar[]; ligadas: Map<string, string>; error: unknown }> {
  const [c, l] = await Promise.all([
    supabase.from('bills').select(CAMPOS_CONTA).neq('status', 'cancelada').gte('vencimento', de).lte('vencimento', ate).order('vencimento'), buscarLigadas()]);
  return { contas: (c.data ?? []) as ContaPagar[], ligadas: l.ligadas, error: c.error ?? l.error };
}
