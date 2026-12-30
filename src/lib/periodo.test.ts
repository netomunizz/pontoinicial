import { describe, expect, it } from 'vitest';
import { acontecendo, ocorrencia, textoPeriodo } from './periodo';

describe('lembrete com começo e fim', () => {
  it('diz quanto falta para começar e para acabar', () => {
    expect(textoPeriodo('2027-01-10', '2027-01-20', '2027-01-05')).toBe('faltam 5 dias');
    expect(textoPeriodo('2027-01-10', '2027-01-20', '2027-01-09')).toBe('começa amanhã');
    expect(textoPeriodo('2027-01-10', '2027-01-20', '2027-01-10')).toBe('começa hoje · 11 dias');
    expect(textoPeriodo('2027-01-10', '2027-01-20', '2027-01-12')).toBe('faltam 8 dias para acabar');
    expect(textoPeriodo('2027-01-10', '2027-01-20', '2027-01-19')).toBe('acaba amanhã');
    expect(textoPeriodo('2027-01-10', '2027-01-20', '2027-01-20')).toBe('acaba hoje');
    expect(textoPeriodo('2027-01-10', '2027-01-20', '2027-01-22')).toBe('acabou há 2 dias');
    expect(acontecendo('2027-01-10', '2027-01-20', '2027-01-15')).toBe(true);
  });
  it('anual continua aparecendo enquanto está acontecendo', () => {
    expect(ocorrencia('2025-12-28', '2026-01-03', true, '2027-01-02')).toEqual({ inicio: '2026-12-28', fim: '2027-01-03' });
    expect(ocorrencia('2025-12-28', '2026-01-03', true, '2027-01-04')).toEqual({ inicio: '2027-12-28', fim: '2028-01-03' });
    expect(ocorrencia('2027-02-01', null, false, '2027-01-04')).toEqual({ inicio: '2027-02-01', fim: null });
  });
});
