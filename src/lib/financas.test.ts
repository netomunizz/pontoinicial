import { describe, expect, it } from 'vitest';
import { centavos, lerValorDigitado, paraDecimal, brl } from './dinheiro';
import { porCategoria, porResponsavel, resumo, somaSaldos, situacao, type Lancamento } from './financas';

const l = (p: Partial<Lancamento>): Lancamento => ({ id: 'x', user_id: 'u', conta_id: 'c', tipo: 'entrada', valor: 0, dia: '2027-01-01',
  categoria_id: null, descricao: 'd', transferencia_id: null, estornado_em: null, ...p });

describe('dinheiro', () => {
  it('sem erro de float', () => {
    expect(centavos('0.1') + centavos('0.2')).toBe(30);
    expect(centavos(1000)).toBe(100000);
    expect(centavos('-150.35')).toBe(-15035);
  });
  it('lê valor digitado em pt-BR', () => {
    expect(lerValorDigitado('1.234,56')).toBe(123456);
    expect(lerValorDigitado('R$ 10')).toBe(1000);
    expect(lerValorDigitado('10,5')).toBe(1050);
    expect(lerValorDigitado('1,234')).toBeNull();
    expect(lerValorDigitado('abc')).toBeNull();
  });
  it('converte para decimal do banco', () => {
    expect(paraDecimal(1050)).toBe('10.50');
    expect(paraDecimal(-5)).toBe('-0.05');
    expect(brl(200000).replace(/\s/g, ' ')).toBe('R$ 2.000,00');
  });
});

describe('finanças', () => {
  it('1000 + 1000 = 2000 consolidado', () => {
    const s = [{ conta_id: '1', user_id: 'a', nome: 'A', tipo: 'corrente', ativa: true, saldo: 1000 },
               { conta_id: '2', user_id: 'b', nome: 'B', tipo: 'corrente', ativa: true, saldo: '1000.00' }];
    expect(somaSaldos(s)).toBe(200000);
    expect(somaSaldos(s, 'a')).toBe(100000);
  });
  it('transferência, ajuste e estornado não entram no resumo', () => {
    const r = resumo([l({ tipo: 'entrada', valor: 500 }), l({ tipo: 'saida', valor: -120.5 }),
      l({ tipo: 'transferencia', valor: 300, transferencia_id: 't' }), l({ tipo: 'transferencia', valor: -300, transferencia_id: 't' }),
      l({ tipo: 'ajuste', valor: 50 }), l({ tipo: 'saida', valor: -999, estornado_em: '2027-01-02' })]);
    expect(r).toEqual({ entradas: 50000, saidas: 12050, economia: 37950, pix: 0 });
  });
  it('Pix para uma pessoa (mãe) sai do casal: entra no "saiu" e em pix', () => {
    const r = resumo([l({ tipo: 'entrada', valor: 500 }), l({ tipo: 'transferencia', valor: -100, transferencia_id: 't', conta_id: 'nu' }),
      l({ tipo: 'transferencia', valor: 100, transferencia_id: 't', conta_id: 'mae' })], [], new Set(['mae']));
    expect(r).toEqual({ entradas: 50000, saidas: 10000, economia: 40000, pix: 10000 });
  });
  it('situação das contas', () => {
    const c = { id: '1', user_id: 'a', descricao: 'Luz', valor: 100, categoria_id: null, status: 'pendente' as const };
    expect(situacao({ ...c, vencimento: '2027-01-09' }, '2027-01-10')).toBe('atrasada');
    expect(situacao({ ...c, vencimento: '2027-01-12' }, '2027-01-10')).toBe('vence-logo');
    expect(situacao({ ...c, vencimento: '2027-02-12' }, '2027-01-10')).toBe('pendente');
    expect(situacao({ ...c, vencimento: '2027-01-09', status: 'paga' }, '2027-01-10')).toBe('paga');
  });
  it('compra no cartão conta uma vez: parcela sim, pagamento da fatura não', () => {
    const parc = [{ valor: 200, card_purchases: { categoria_id: 'c1', estornado_em: null, user_id: 'a', descricao: 'Geladeira' } },
                  { valor: 50, card_purchases: { categoria_id: 'c1', estornado_em: '2027-01-02', user_id: 'a', descricao: 'Estornada' } }];
    const r = resumo([l({ tipo: 'fatura', valor: -200 })], parc);
    expect(r.saidas).toBe(20000);
    expect(porCategoria([], parc).get('c1')).toBe(20000);
  });
  it('separa por responsável: quem recebeu e quem pagou (cartão pela parcela)', () => {
    const parc = [{ valor: 100, card_purchases: { categoria_id: null, estornado_em: null, user_id: 'a', descricao: 'Moto', responsavel_id: 'b' } }];
    const m = porResponsavel([l({ tipo: 'entrada', valor: 3000, responsavel_id: 'a' }), l({ tipo: 'saida', valor: -50, responsavel_id: 'b' }),
      l({ tipo: 'saida', valor: -20 }), l({ tipo: 'transferencia', valor: -10, transferencia_id: 't' })], parc);
    expect(m.get('a')).toEqual({ entradas: 300000, saidas: 0 });
    expect(m.get('u')).toEqual({ entradas: 0, saidas: 2000 });
    expect(m.get('b')).toEqual({ entradas: 0, saidas: 15000 });
  });
});
