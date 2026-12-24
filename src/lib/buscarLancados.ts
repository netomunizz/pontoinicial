import { supabase } from './supabase';
import { somarDias } from './datas';
import type { Pergunta } from './chat';
import type { CompraLancada, ContaLancada, DadosLancados, TransacaoLancada } from './lancados';

const TRANSACAO = 'id,user_id,responsavel_id,conta_id,tipo,valor,dia,categoria_id,descricao,transferencia_id,divisao_id,criado_em';
const COMPRA = 'id,user_id,responsavel_id,cartao_id,valor_total,parcelas,dia_compra,categoria_id,descricao,divisao_id,criado_em';
const CONTA = 'id,user_id,descricao,valor,vencimento,status,categoria_id,cobranca_de,criado_em';

const semRepetir = <T extends { id: string }>(...listas: (T[] | null)[]) => [...new Map(listas.flatMap((l) => l ?? []).map((x) => [x.id, x])).values()];

/** Compras no cartão pela data da compra. */
export async function buscarCompras(de: string, ate: string): Promise<{ compras: CompraLancada[]; error: unknown }> {
  const { data, error } = await supabase.from('card_purchases').select(COMPRA).is('estornado_em', null).gte('dia_compra', de).lte('dia_compra', ate).limit(1000);
  return { compras: (data ?? []) as CompraLancada[], error };
}

/** O que está lançado, pela data do gasto e também pelo dia em que foi digitado. */
export async function buscarLancados(q: Pergunta, hoje: string) {
  // procurando um nome, olha os últimos 60 dias: pode ter sido lançado com outra data
  const antes = somarDias(hoje, -60), de = q.busca && antes < q.de ? antes : q.de, ate = q.busca && hoje > q.ate ? hoje : q.ate;
  const ini = new Date(`${q.de}T00:00:00`).toISOString(), fim = new Date(`${somarDias(q.ate, 1)}T00:00:00`).toISOString();
  const tr = () => supabase.from('transactions').select(TRANSACAO).is('estornado_em', null).order('criado_em', { ascending: false });
  const cc = () => supabase.from('card_purchases').select(COMPRA).is('estornado_em', null).order('criado_em', { ascending: false });
  const contas = supabase.from('bills').select(CONTA).neq('status', 'cancelada').order('vencimento').limit(1000);
  const [t1, t2, c1, c2, b, pg, ac, ct, pe] = await Promise.all([
    tr().gte('dia', de).lte('dia', ate).limit(1000), tr().gte('criado_em', ini).lt('criado_em', fim).limit(500),
    cc().gte('dia_compra', de).lte('dia_compra', ate).limit(1000), cc().gte('criado_em', ini).lt('criado_em', fim).limit(500),
    q.busca ? contas.gte('vencimento', antes) : contas.gte('criado_em', ini).lt('criado_em', fim),
    supabase.from('bills').select('transacao_id').eq('status', 'paga').not('transacao_id', 'is', null).order('pago_em', { ascending: false }).limit(1000),
    supabase.from('saldos').select('conta_id,nome'), supabase.from('credit_cards').select('id,nome'), supabase.from('pessoas').select('conta_id,nome'),
  ]);
  const dados: Pick<DadosLancados, 'transacoes' | 'compras' | 'contas' | 'pagas' | 'nomesConta' | 'nomesCartao' | 'pessoasPix'> = {
    transacoes: semRepetir(t1.data as TransacaoLancada[] | null, t2.data as TransacaoLancada[] | null),
    compras: semRepetir(c1.data as CompraLancada[] | null, c2.data as CompraLancada[] | null),
    contas: (b.data ?? []) as ContaLancada[],
    pagas: new Set((pg.data ?? []).map((x) => x.transacao_id as string)),
    nomesConta: new Map((ac.data ?? []).map((x) => [x.conta_id as string, x.nome as string])),
    nomesCartao: new Map((ct.data ?? []).map((x) => [x.id as string, x.nome as string])),
    pessoasPix: new Map((pe.data ?? []).map((x) => [x.conta_id as string, x.nome as string])),
  };
  return { dados, erro: [t1, t2, c1, c2, b, pg, ac, ct, pe].find((r) => r.error)?.error ?? null };
}
