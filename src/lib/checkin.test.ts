import { describe, expect, it } from 'vitest';
import { diasFaltando, fimDeSemana } from './checkin';

describe('check-in', () => {
  it('sábado e domingo são fim de semana', () => {
    expect(fimDeSemana('2026-12-19')).toBe(true); // sábado
    expect(fimDeSemana('2026-12-20')).toBe(true); // domingo
    expect(fimDeSemana('2026-12-21')).toBe(false); // segunda
  });
  it('lista os dias esquecidos, do mais antigo, sem passar do primeiro check-in', () => {
    const feitos = new Set(['2026-12-15', '2026-12-16', '2026-12-18', '2026-12-21']);
    expect(diasFaltando(feitos, '2026-12-21', '2026-12-15')).toEqual(['2026-12-17', '2026-12-19', '2026-12-20']);
  });
  it('quem nunca fez check-in não recebe cobrança; e olha no máximo o limite', () => {
    expect(diasFaltando(new Set(), '2026-12-21', null)).toEqual([]);
    expect(diasFaltando(new Set(), '2026-12-21', '2026-01-01', 3)).toEqual(['2026-12-18', '2026-12-19', '2026-12-20']);
  });
});
