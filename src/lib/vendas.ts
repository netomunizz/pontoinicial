// Vendas do Empreender: itens, acréscimo/desconto, entrega e andamento do pedido. Valores em centavos.
import { centavos, type Centavos } from './dinheiro';

export type Status = 'lancado' | 'fazendo' | 'pronto' | 'entregue';
export interface Item { produto_id: string | null; nome: string; valor: number | string; qtd: number }
export interface Venda {
  id: string; dono_id: string; cliente_id: string | null; dia: string; entrega: string | null; descricao: string | null;
  acrescimo: number | string; desconto: number | string; total: number | string; status: Status;
  entrega_tipo: 'definir' | 'retirada' | 'delivery'; taxa_entrega: number | string; entrega_paga: 'junto' | 'motoboy';
  entregue_em: string | null; recebido_em: string | null; forma: string | null; venda_itens?: Item[];
}
export interface Cliente { id: string; dono_id: string; nome: string; telefone: string | null; obs: string | null }

export const STATUS: { k: Status; rotulo: string }[] = [
  { k: 'lancado', rotulo: 'Lançado' }, { k: 'fazendo', rotulo: 'Fazendo' }, { k: 'pronto', rotulo: 'Pronto' }, { k: 'entregue', rotulo: 'Entregue' },
];
export const rotuloStatus = (v: Pick<Venda, 'status' | 'entrega_tipo'>, servico = false) => (v.status === 'entregue' && servico ? 'Concluído' : v.status === 'entregue' && v.entrega_tipo === 'retirada' ? 'Retirado' : STATUS.find((s) => s.k === v.status)?.rotulo ?? v.status);
export const proximoStatus = (s: Status): Status | null => (s === 'lancado' ? 'fazendo' : s === 'fazendo' ? 'pronto' : s === 'pronto' ? 'entregue' : null);

/** Soma dos itens + acréscimo − desconto (o valor do produto, sem a entrega). */
export function totalVenda(itens: Item[], acrescimo: Centavos, desconto: Centavos): Centavos {
  return itens.reduce((t, i) => t + centavos(i.valor) * i.qtd, 0) + acrescimo - desconto;
}

/** Quanto o cliente paga para a gente e o que acontece com a entrega. */
export function pagamento(v: Pick<Venda, 'total' | 'entrega_tipo' | 'taxa_entrega' | 'entrega_paga'>) {
  const produto = centavos(v.total), taxa = v.entrega_tipo === 'delivery' ? centavos(v.taxa_entrega) : 0;
  const junto = taxa > 0 && v.entrega_paga === 'junto';
  return { produto, taxa, junto, clientePaga: produto + (junto ? taxa : 0), motoboyDireto: taxa > 0 && !junto };
}

/** Clientes do mais vendido para o menos (só vendas que não foram apagadas). */
export function ranking(vendas: Venda[], clientes: Cliente[]) {
  const por = new Map<string, { vendas: number; total: Centavos; ultima: string }>();
  for (const v of vendas) {
    if (!v.cliente_id) continue;
    const r = por.get(v.cliente_id) ?? { vendas: 0, total: 0, ultima: '' };
    r.vendas++; r.total += centavos(v.total); if (v.dia > r.ultima) r.ultima = v.dia;
    por.set(v.cliente_id, r);
  }
  return clientes.map((c) => ({ c, ...(por.get(c.id) ?? { vendas: 0, total: 0, ultima: '' }) }))
    .sort((a, b) => b.total - a.total || b.vendas - a.vendas || a.c.nome.localeCompare(b.c.nome));
}

/** Pedidos ainda não entregues com dia de entrega: viram lembrete no Início. */
export function aEntregar(vendas: Venda[], hoje: string, ate: string) {
  return vendas.filter((v) => v.status !== 'entregue' && v.entrega && v.entrega <= ate).sort((a, b) => (a.entrega ?? '').localeCompare(b.entrega ?? '')).map((v) => ({ v, atrasada: (v.entrega ?? '') < hoje }));
}

/** Totais de um período: vendido, recebido, a receber. */
export function resumoVendas(vendas: Venda[]) {
  let vendido = 0, recebido = 0;
  for (const v of vendas) { const t = centavos(v.total); vendido += t; if (v.recebido_em) recebido += t; }
  return { vendido, recebido, aReceber: vendido - recebido, pedidos: vendas.length };
}
