import { describe, expect, it } from 'vitest';
import { competenciaCompra } from './assistente';
import { faturasAntigas } from './apagar';
import { feriadoDaAgenda } from './feriados';

describe('feriados', () => {
  it('vêm dos lembretes', () => {
    const a = [{ titulo: 'Feriado: Festa da cidade', dia: '2027-08-03', repete_anual: true }, { titulo: 'Feriado: Ponte', dia: '2027-10-08', repete_anual: false }, { titulo: 'Dentista', dia: '2027-08-04', repete_anual: false }];
    expect(feriadoDaAgenda(a, '2029-08-03')).toBe('Festa da cidade'); expect(feriadoDaAgenda(a, '2028-10-08')).toBeNull(); expect(feriadoDaAgenda(a, '2027-08-04')).toBeNull();
  });
});

describe('cartão de 2026 para quem começa em janeiro de 2027', () => {
  it('compra antes do fechamento fica em dezembro; depois, em janeiro', () => {
    expect(competenciaCompra('2026-12-05', 5, 12)).toBe('2026-12-01'); expect(competenciaCompra('2026-12-06', 5, 12)).toBe('2027-01-01'); expect(competenciaCompra('2026-10-20', 5, 12)).toBe('2026-11-01');
  });
  it('acha só as faturas de 2026 em aberto', () => {
    const f = (vencimento: string, status: 'pendente' | 'paga', fatura = true) => ({ chave: vencimento + status + fatura, descricao: 'x', valor: 1, vencimento, status, variavel: false, dono: 'j', ...(fatura ? { fatura: { cartao_id: 'c', competencia: vencimento, total: 1, pago: 0, restante: 1 } } : {}) });
    expect(faturasAntigas([f('2026-11-12', 'pendente'), f('2026-12-12', 'paga'), f('2026-12-20', 'pendente', false), f('2027-01-12', 'pendente')]).map((x) => x.vencimento)).toEqual(['2026-11-12']);
  });
});
