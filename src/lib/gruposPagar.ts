// Contas a pagar em grupos fáceis de achar: cartões primeiro, depois cada grupo de categoria. Ou por data.
import { centavos, type Centavos } from './dinheiro';
import { nDeN, type ParcelaMes } from './financas';
import { nomeCompleto, nomeGrupo, type Categoria } from './categorias';
import { mesAno } from './eventos';
import { somaPendente, type FaturaCartao, type ItemPagar } from './apagar';

export interface GrupoPagar { chave: string; nome: string; tipo: 'atrasadas' | 'cartoes' | 'categoria' | 'data'; itens: ItemPagar[]; total: Centavos }
export const SEM_CATEGORIA = 'Sem categoria';

const soma = (l: ItemPagar[]) => l.reduce((t, i) => t + (i.variavel ? 0 : i.valor), 0);

/** `de` = começo do período: o que ficou pendente de antes vira "Atrasadas", no topo. */
export function agrupar(itens: ItemPagar[], cats: Categoria[], modo: 'categoria' | 'data', de: string): GrupoPagar[] {
  const m = new Map<string, GrupoPagar>();
  const por = (chave: string, nome: string, tipo: GrupoPagar['tipo'], i: ItemPagar) => { const g = m.get(chave) ?? { chave, nome, tipo, itens: [], total: 0 }; g.itens.push(i); m.set(chave, g); };
  const meses = new Set(itens.filter((i) => i.vencimento >= de).map((i) => i.vencimento.slice(0, 7)));
  for (const i of itens) {
    if (i.status === 'pendente' && i.vencimento < de) por('atrasadas', 'Atrasadas de antes', 'atrasadas', i);
    else if (modo === 'data') {
      const mes = i.vencimento.slice(0, 7), d = Number(i.vencimento.slice(8)), parte = d <= 10 ? '1 a 10' : d <= 20 ? '11 a 20' : '21 em diante';
      if (meses.size > 1) por(mes, mesAno(`${mes}-01`), 'data', i); else por(`${mes}-${parte.slice(0, 2)}`, `Dia ${parte}`, 'data', i);
    } else if (i.fatura) por('cartoes', 'Cartões', 'cartoes', i);
    else { const n = (i.conta?.categoria_id && nomeGrupo(cats, i.conta.categoria_id)) || SEM_CATEGORIA; por(`c-${n}`, n, 'categoria', i); }
  }
  const l = [...m.values()].map((g) => ({ ...g, total: soma(g.itens) }));
  const peso = (g: GrupoPagar) => (g.tipo === 'atrasadas' ? 0 : g.tipo === 'cartoes' ? 1 : g.nome === SEM_CATEGORIA ? 3 : 2);
  // data: na ordem em que vence; categoria: a que pesa mais primeiro
  return modo === 'data' ? l.sort((a, b) => peso(a) - peso(b)) : l.sort((a, b) => peso(a) - peso(b) || b.total - a.total || a.nome.localeCompare(b.nome));
}

export interface ComprasCategoria { nome: string; total: Centavos; itens: { descricao: string; parcela: string; valor: Centavos }[] }
type ParcelaFatura = ParcelaMes & { cartao_id?: string; competencia?: string };

/** O que tem dentro da fatura, por categoria, da maior para a menor. */
export function comprasDaFatura(f: FaturaCartao, parcelas: ParcelaFatura[], cats: Categoria[]): ComprasCategoria[] {
  const m = new Map<string, ComprasCategoria>();
  for (const p of parcelas) {
    const c = p.card_purchases;
    if (!c || c.estornado_em || p.cartao_id !== f.cartao_id || p.competencia !== f.competencia) continue;
    const nome = (c.categoria_id && nomeCompleto(cats, c.categoria_id)) || SEM_CATEGORIA, valor = centavos(p.valor);
    const g = m.get(nome) ?? { nome, total: 0, itens: [] };
    g.itens.push({ descricao: c.descricao, parcela: nDeN(p.numero, c.parcelas), valor }); g.total += valor; m.set(nome, g);
  }
  for (const g of m.values()) g.itens.sort((a, b) => b.valor - a.valor);
  return [...m.values()].sort((a, b) => b.total - a.total);
}

/** Resumo do período, sem o que ficou de antes. */
export function resumoPagar(itens: ItemPagar[], de: string) {
  const l = itens.filter((i) => i.vencimento >= de), falta = somaPendente(l);
  const pago = l.reduce((t, i) => t + (i.status === 'paga' ? i.valor : i.fatura ? centavos(i.fatura.pago) : 0), 0);
  return { falta, pago, total: falta + pago, atrasado: somaPendente(itens.filter((i) => i.vencimento < de)),
    proxima: l.filter((i) => i.status === 'pendente').sort((a, b) => a.vencimento.localeCompare(b.vencimento))[0] as ItemPagar | undefined };
}
