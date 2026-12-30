import { describe, expect, it } from 'vitest';
import { separarJuros, venceu } from './juros';

describe('juros da fatura', () => {
  it('separa os juros do que foi pago', () => {
    expect(separarJuros('215,40', 20000)).toEqual({ ok: true, juros: 1540 });
    expect(separarJuros('200', 20000)).toEqual({ ok: true, juros: 0 });
    expect(separarJuros('', 20000)).toEqual({ ok: true, juros: 0 });
  });
  it('recusa valor menor, estranho ou alto demais', () => {
    expect(separarJuros('150', 20000).ok).toBe(false);
    expect(separarJuros('abc', 20000).ok).toBe(false);
    expect(separarJuros('5000', 20000).ok).toBe(false);
  });
  it('só pergunta depois do vencimento', () => {
    expect(venceu('2027-01-12', '2027-01-12')).toBe(false);
    expect(venceu('2027-01-12', '2027-01-13')).toBe(true);
  });
});
