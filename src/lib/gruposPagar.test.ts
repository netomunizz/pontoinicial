import { describe, expect, it } from 'vitest';
import { agrupar, comprasDaFatura, resumoPagar } from './gruposPagar';
import type { ItemPagar } from './apagar';
import type { Categoria } from './categorias';

const cats = [{ id: 'm', nome: 'Moradia', pai_id: null }, { id: 'al', nome: 'Aluguel', pai_id: 'm' }, { id: 'v', nome: 'Veículo', pai_id: null }].map((c) => ({ tipo: 'despesa', ativa: true, ...c })) as Categoria[];
const it_ = (chave: string, vencimento: string, valor: number, x: Partial<ItemPagar> & { cat?: string | null } = {}): ItemPagar =>
  ({ chave, descricao: chave, valor, vencimento, status: 'pendente', variavel: false, dono: 'u', conta: { categoria_id: x.cat ?? null } as never, ...x });
const fat = it_('f', '2027-01-10', 5000, { conta: undefined, fatura: { cartao_id: 'k', competencia: '2027-01-01', total: 80, pago: 30, restante: 50 } });
const lista = [it_('luz', '2027-01-25', 1000), it_('velha', '2026-12-05', 700, { cat: 'v' }), it_('moto', '2027-01-20', 3000, { cat: 'v' }), it_('casa', '2027-01-12', 9000, { cat: 'al' }), it_('agua', '2027-01-15', 9900, { cat: 'al', variavel: true }), fat];

describe('grupos das contas a pagar', () => {
  it('atrasadas, cartões, categorias da maior para a menor, sem categoria no fim', () => {
    expect(agrupar(lista, cats, 'categoria', '2027-01-01').map((g) => [g.nome, g.total, g.itens.length])).toEqual(
      [['Atrasadas de antes', 700, 1], ['Cartões', 5000, 1], ['Moradia', 9000, 2], ['Veículo', 3000, 1], ['Sem categoria', 1000, 1]]);
  });
  it('nenhuma conta some nem repete ao agrupar', () => {
    for (const modo of ['categoria', 'data'] as const) expect(agrupar(lista, cats, modo, '2027-01-01').flatMap((g) => g.itens.map((i) => i.chave)).sort()).toEqual(lista.map((i) => i.chave).sort());
  });
  it('por data: um mês em três partes; vários meses, um grupo por mês', () => {
    const l = [...lista].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    expect(agrupar(l, cats, 'data', '2027-01-01').map((g) => g.nome)).toEqual(['Atrasadas de antes', 'Dia 1 a 10', 'Dia 11 a 20', 'Dia 21 em diante']);
    expect(agrupar([...l, it_('fev', '2027-02-03', 1)], cats, 'data', '2027-01-01')).toHaveLength(3);
  });
  it('dentro da fatura, por categoria, sem estornadas nem outro cartão', () => {
    const p = (descricao: string, valor: number, categoria_id: string | null, x = {}) => ({ valor, numero: 1, cartao_id: 'k', competencia: '2027-01-01', card_purchases: { parcelas: 3, categoria_id, estornado_em: null, user_id: 'u', descricao, ...x } });
    const r = comprasDaFatura(fat.fatura!, [p('pneu', 50, 'v'), p('sofa', 20, 'al'), p('oleo', 10, 'v'), p('x', 9, 'v', { estornado_em: 'z' }), { ...p('y', 9, 'v'), cartao_id: 'outro' }], cats);
    expect(r.map((g) => [g.total, g.itens.map((i) => `${i.descricao} ${i.parcela}`)])).toEqual([[6000, ['pneu 1/3', 'oleo 1/3']], [2000, ['sofa 1/3']]]);
  });
  it('resumo: fatura paga em parte conta o que já saiu; atrasada fica fora do mês', () => {
    const r = resumoPagar([...lista, it_('paga', '2027-01-02', 400, { status: 'paga' })], '2027-01-01');
    expect([r.falta, r.pago, r.total, r.atrasado, r.proxima?.chave]).toEqual([18000, 3400, 21400, 700, 'f']);
  });
});
