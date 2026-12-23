import { describe, expect, it } from 'vitest';
import { doPeriodo, itensAPagar, somaPendente } from './apagar';
import type { ContaPagar } from './financas';

const c = (id: string, vencimento: string, valor: number, o: Partial<ContaPagar> = {}) => ({ id, user_id: 'u', descricao: id, valor, vencimento, status: 'pendente', categoria_id: null, ...o }) as ContaPagar;
const cartoes = [{ cartao_id: 'k', nome: 'Roxo', user_id: 'u', dia_vencimento: 31 }];
const f = (competencia: string, total: number, pago: number) => ({ cartao_id: 'k', competencia, total, pago, restante: total - pago });

describe('contas a pagar com faturas', () => {
  const itens = itensAPagar([c('luz', '2027-02-10', 1, { variavel: true }), c('net', '2027-02-05', 100), c('velha', '2027-01-03', 40), c('paga', '2027-01-04', 9, { status: 'paga' })],
    [f('2027-02-01', 300, 50), f('2027-01-01', 80, 80), f('2027-03-01', 0, 0)], cartoes);
  it('mostra a fatura no vencimento do cartão, com o que falta', () => {
    expect(itens.find((i) => i.chave === 'fk2027-02-01')).toMatchObject({ descricao: 'Fatura Roxo', valor: 25000, vencimento: '2027-02-28', status: 'pendente' });
    expect(itens.find((i) => i.chave === 'fk2027-01-01')).toMatchObject({ valor: 8000, status: 'paga' });
    expect(itens.some((i) => i.chave === 'fk2027-03-01')).toBe(false);
  });
  it('período traz as atrasadas de antes, sem as pagas, e soma só o que tem valor', () => {
    const v = doPeriodo(itens, '2027-02-01', '2027-02-28', '2027-02-02');
    expect(v.map((i) => i.chave)).toEqual(['velha', 'net', 'luz', 'fk2027-02-01']);
    expect(somaPendente(v)).toBe(39000);
  });
});

describe('número da parcela', () => {
  it('5/6 nas parceladas; fixa e única sem número', () => {
    const l = itensAPagar([c('a', '2027-01-01', 10, { parcela: 5, parcelas: 6 }), c('b', '2027-01-02', 10), c('d', '2027-01-03', 10, { parcela: 1, parcelas: 1 })], [], []);
    expect(l.map((x) => x.parcela)).toEqual(['5/6', '', '']);
  });
});
