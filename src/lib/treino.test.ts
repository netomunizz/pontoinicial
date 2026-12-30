import { describe, expect, it } from 'vitest';
import { evolucao, fmtCarga, lerPeso, passo, proximo, relogio } from './treino';

describe('treino', () => {
  it('mostra kg e placas', () => {
    expect(fmtCarga(200, 'kg')).toBe('200 kg');
    expect(fmtCarga(22.5, 'kg')).toBe('22,5 kg');
    expect(fmtCarga(1, 'placas')).toBe('1 placa');
    expect(fmtCarga(8, 'placas')).toBe('8 placas');
    expect(lerPeso('22,5')).toBe(22.5);
    expect(lerPeso('')).toBeNull();
    expect(lerPeso('abc')).toBeNull();
    expect(passo(8, 'placas')).toBe(1);
    expect(passo(10, 'kg')).toBe(2);
    expect(passo(200, 'kg')).toBe(5);
  });
  it('compara com a última vez só na mesma unidade', () => {
    expect(evolucao(210, { valor: 200, unidade: 'kg' }, 'kg')).toEqual({ tipo: 'subiu', texto: 'Evoluiu! +10 kg desde a última vez' });
    expect(evolucao(8, { valor: 8, unidade: 'placas' }, 'placas').tipo).toBe('igual');
    expect(evolucao(7, { valor: 8, unidade: 'placas' }, 'placas').texto).toBe('1 placa a menos que a última vez');
    expect(evolucao(8, { valor: 200, unidade: 'kg' }, 'placas').tipo).toBe('primeira');
    expect(evolucao(null, undefined, 'kg').tipo).toBe('sem');
  });
  it('acha o próximo exercício e formata o descanso', () => {
    expect(proximo(['a', 'b', 'c'], new Set(['a']), 0)).toBe(1);
    expect(proximo(['a', 'b', 'c'], new Set(['c']), 2)).toBe(0);
    expect(proximo(['a', 'b'], new Set(['a', 'b']), 0)).toBe(-1);
    expect(relogio(90)).toBe('1:30');
    expect(relogio(5)).toBe('0:05');
  });
});
