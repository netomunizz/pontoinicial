// Quanto o mês custa. É a MESMA conta em Início, Finanças, Relatórios e chat:
// faturas que vencem no período + contas que vencem no período (pagas ou não) + gastos à vista e Pix para pessoas.
import { centavos, type Centavos } from './dinheiro';
import { nDeN, ehPixPessoa, type ContaPagar, type Lancamento } from './financas';
import { somaPendente, type ItemPagar } from './apagar';

/** Troca o pagamento de cada conta pela própria conta, no dia em que ela vence. Assim ela pesa no mês certo e uma vez só,
 *  mesmo paga adiantada, atrasada ou por fora. `ligadas` = saídas que são pagamento de conta. */
export function comContas(lancs: Lancamento[], contas: ContaPagar[], ligadas: ReadonlyMap<string, string>): Lancamento[] {
  const out = lancs.filter((l) => !ligadas.has(l.id));
  for (const c of contas) {
    if (c.status === 'cancelada' || (c.status === 'pendente' && c.variavel)) continue;
    const quem = (c.status === 'paga' && c.pago_por) || (c.responsavel_id ?? c.user_id);
    out.push({ id: `b${c.id}`, user_id: quem, responsavel_id: quem, conta_id: '', tipo: 'saida', valor: -centavos(c.valor) / 100, dia: c.vencimento, categoria_id: c.categoria_id,
      descricao: c.descricao, parcela: nDeN(c.parcela, c.parcelas), transferencia_id: null, estornado_em: null, conta: c.status === 'paga' ? 'paga' : 'pendente' });
  }
  return out;
}

export interface Custo { cartoes: Centavos; contas: Centavos; outros: Centavos; total: Centavos; falta: Centavos; pago: Centavos; atrasadas: Centavos; aConfirmar: number }

export function custoDoPeriodo(itens: ItemPagar[], lancs: Lancamento[], ligadas: ReadonlyMap<string, string>, pessoas: ReadonlySet<string>, de: string, ate: string, hoje: string): Custo {
  const no = (d: string) => d >= de && d <= ate;
  const dentro = itens.filter((i) => no(i.vencimento) && i.status !== 'cancelada');
  const cartoes = dentro.reduce((t, i) => t + (i.fatura ? centavos(i.fatura.total) : 0), 0);
  const contas = dentro.reduce((t, i) => t + (i.conta && !i.variavel ? i.valor : 0), 0);
  const outros = lancs.reduce((t, l) => {
    if (l.estornado_em || ligadas.has(l.id) || !no(l.dia)) return t;
    return l.tipo === 'saida' ? t - centavos(l.valor) : ehPixPessoa(l, pessoas) ? t + centavos(l.valor) : t;
  }, 0);
  const total = cartoes + contas + outros, falta = somaPendente(dentro);
  return { cartoes, contas, outros, total, falta, pago: total - falta, aConfirmar: dentro.filter((i) => i.variavel).length,
    atrasadas: somaPendente(itens.filter((i) => i.vencimento < de && i.vencimento < hoje)) };
}
