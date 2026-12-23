// Tudo que falta pagar numa lista só: contas e faturas dos cartões. A fatura vem do próprio cartão, então pagar aqui ou lá dá no mesmo.
import { centavos, type Centavos } from './dinheiro';
import { PRIMEIRO_MES, diaNoMes } from './datas';
import { nDeN, type ContaPagar } from './financas';

export interface FaturaCartao { cartao_id: string; competencia: string; total: number | string; pago: number | string; restante: number | string }
interface CartaoMin { cartao_id: string; nome: string; user_id: string; dia_vencimento: number | null }

export interface ItemPagar {
  chave: string; descricao: string; valor: Centavos; vencimento: string; status: ContaPagar['status']; variavel: boolean; dono: string;
  parcela?: string; // "5/6"
  conta?: ContaPagar; fatura?: FaturaCartao;
}

export function itensAPagar(contas: ContaPagar[], faturas: FaturaCartao[], cartoes: CartaoMin[]): ItemPagar[] {
  const out: ItemPagar[] = contas.map((c) => ({ chave: c.id, descricao: c.descricao, valor: centavos(c.valor), vencimento: c.vencimento, status: c.status,
    variavel: !!c.variavel && c.status === 'pendente', dono: (c.status === 'paga' && c.pago_por) || (c.responsavel_id ?? c.user_id), parcela: nDeN(c.parcela, c.parcelas), conta: c }));
  for (const f of faturas) {
    const k = cartoes.find((x) => x.cartao_id === f.cartao_id);
    if (!k || centavos(f.total) <= 0) continue;
    const resta = centavos(f.restante);
    out.push({ chave: `f${f.cartao_id}${f.competencia}`, descricao: `Fatura ${k.nome}`, valor: resta > 0 ? resta : centavos(f.total),
      vencimento: diaNoMes(f.competencia.slice(0, 7), k.dia_vencimento ?? 31), status: resta > 0 ? 'pendente' : 'paga', variavel: false, dono: k.user_id, fatura: f });
  }
  return out.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao));
}

/** O que vence no período + o que ficou atrasado de antes. */
export const doPeriodo = (itens: ItemPagar[], de: string, ate: string, hoje: string) =>
  itens.filter((i) => (i.vencimento >= de && i.vencimento <= ate) || (i.status === 'pendente' && i.vencimento < de && i.vencimento < hoje));

export const somaPendente = (itens: ItemPagar[]): Centavos => itens.reduce((t, i) => t + (i.status === 'pendente' && !i.variavel ? i.valor : 0), 0);

/** Faturas de antes do primeiro mês de uso: vêm de compras parceladas antigas e quase sempre já foram pagas fora do app. */
export const faturasAntigas = (itens: ItemPagar[]) => itens.filter((i) => i.fatura && i.status === 'pendente' && i.vencimento < `${PRIMEIRO_MES}-01`);
